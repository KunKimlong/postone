import "server-only";

import type { Platform } from "@/platforms";
import type {
  AccountsOverview,
  ConnectedAccount,
  PublishAnswer,
  PublishRequest,
  PublishResult,
  PublisherConnector,
} from "../types";
import { NoAnswerError, UploadPostError, callUploadPost, uploadPostKey, uploadPostProfile } from "./client";
import { reasonFor } from "./errors";

type SocialAccount = { display_name?: string; handle?: string; reauth_required?: boolean } | "" | null;
type ProfileAnswer = { profile: { social_accounts?: Record<string, SocialAccount> } };
type StatusResult = {
  platform: string;
  success?: boolean;
  message?: string;
  post_url?: string;
  error_code?: string;
  fallback_to_inbox?: boolean;
  status?: string;
};
type StatusAnswer = { status: string; completed?: boolean; results?: StatusResult[] };

const OUR_PLATFORMS: Platform[] = ["facebook", "tiktok", "telegram"];
const enc = encodeURIComponent;

async function ensureProfile(): Promise<void> {
  try {
    await callUploadPost("POST", "/api/uploadposts/users", { json: { username: uploadPostProfile() } });
  } catch (e) {
    if (e instanceof UploadPostError && e.status === 409) return; // already exists
    throw e;
  }
}

function buildForm(req: PublishRequest): { path: string; form: FormData } {
  const f = new FormData();
  const { target, caption, kind } = req;
  f.append("user", uploadPostProfile());
  f.append("platform[]", target.platform);
  f.append("request_id", req.attemptId);
  f.append("async_upload", "true");

  let path = "/api/upload";
  if (kind === "video") f.append("video", req.files[0]);
  if (kind === "photo") {
    path = "/api/upload_photos";
    for (const file of req.files) f.append("photos[]", file);
  }
  if (kind === "text") path = "/api/upload_text";

  // `title` is Upload-Post's general text field; each platform below gets its own field as well.
  if (caption) f.append("title", caption);

  switch (target.platform) {
    case "facebook": {
      // Always send the Page and the type, or Upload-Post chooses them itself (Architecture, section 4).
      f.append("facebook_page_id", target.options.pageId);
      if (kind === "video") {
        f.append("facebook_media_type", req.facebookVideoType ?? "VIDEO");
        f.append("facebook_description", caption);
      }
      if (kind === "photo") f.append("facebook_media_type", "POSTS");
      break;
    }
    case "tiktok": {
      const o = target.options;
      f.append("privacy_level", o.privacy);
      f.append("disable_comment", String(!o.allowComments));
      // Without this, a post can land in the creator's TikTok drafts without its caption.
      f.append("disable_inbox_fallback", "true");
      f.append("brand_content_toggle", "false");
      f.append("brand_organic_toggle", "false");
      if (kind === "video") {
        f.append("tiktok_title", caption);
        f.append("disable_duet", String(!o.allowDuet));
        f.append("disable_stitch", String(!o.allowStitch));
      } else {
        f.append("tiktok_description", caption);
        f.append("tiktok_title", (caption.split("\n")[0] ?? "").slice(0, 90));
      }
      break;
    }
    case "telegram":
      break; // the caption in `title` is enough
  }
  return { path, form: f };
}

export const uploadPostConnector: PublisherConnector = {
  isConfigured: () => Boolean(uploadPostKey()),

  async getAccounts(): Promise<AccountsOverview> {
    const profile = uploadPostProfile();
    let social: Record<string, SocialAccount> = {};
    try {
      const answer = await callUploadPost<ProfileAnswer>("GET", `/api/uploadposts/users/${enc(profile)}`);
      social = answer.profile.social_accounts ?? {};
    } catch (e) {
      if (e instanceof UploadPostError && e.status === 404) {
        return { profileExists: false, accounts: [], facebookPages: [] };
      }
      throw e;
    }

    const accounts: ConnectedAccount[] = [];
    for (const platform of OUR_PLATFORMS) {
      const a = social[platform];
      if (a && typeof a === "object") {
        accounts.push({
          platform,
          name: a.display_name || a.handle || platform,
          handle: a.handle,
          needsReconnect: Boolean(a.reauth_required),
        });
      }
    }

    const overview: AccountsOverview = { profileExists: true, accounts, facebookPages: [] };

    if (accounts.some((a) => a.platform === "facebook")) {
      try {
        const r = await callUploadPost<{ pages?: { id: string; name: string }[] }>(
          "GET",
          `/api/uploadposts/facebook/pages?profile=${enc(profile)}`,
        );
        overview.facebookPages = (r.pages ?? []).map((p) => ({ id: String(p.id), name: p.name }));
      } catch (e) {
        overview.facebookPagesProblem =
          e instanceof UploadPostError && e.status === 404 ? "No Facebook Page found." : reasonFor(e).reason;
      }
    }

    if (accounts.some((a) => a.platform === "tiktok")) {
      try {
        const r = await callUploadPost<{ privacy_level_options?: string[]; max_video_post_duration_sec?: number }>(
          "GET",
          `/api/uploadposts/tiktok/settings?user=${enc(profile)}`,
        );
        overview.tiktok = {
          privacyOptions: r.privacy_level_options ?? [],
          maxVideoSeconds: r.max_video_post_duration_sec,
        };
      } catch (e) {
        overview.tiktokProblem = reasonFor(e).reason;
      }
    }
    return overview;
  },

  async startConnect(platforms, returnUrl) {
    await ensureProfile();
    const r = await callUploadPost<{ access_url: string }>("POST", "/api/uploadposts/users/generate-jwt", {
      json: {
        username: uploadPostProfile(),
        platforms,
        redirect_url: returnUrl,
        redirect_button_text: "Back to PostOne",
        show_calendar: false, // otherwise posts could be planned on Upload-Post's page, outside PostOne
      },
    });
    return { url: r.access_url };
  },

  async connectTelegram({ botToken, chatId, name }) {
    await ensureProfile();
    await callUploadPost("POST", "/api/uploadposts/users/telegram/credentials", {
      json: { profile_username: uploadPostProfile(), bot_token: botToken, chat_id: chatId, name },
    });
  },

  async publish(req): Promise<PublishAnswer> {
    const { path, form } = buildForm(req);
    try {
      await callUploadPost("POST", path, { form }, { "Idempotency-Key": req.attemptId });
      return { kind: "accepted" };
    } catch (e) {
      if (e instanceof NoAnswerError) return { kind: "unknown" };
      if (e instanceof UploadPostError) {
        // They try again only for 5xx, 408 and 429, so those may still be in progress.
        if (e.status >= 500 || e.status === 408) return { kind: "unknown" };
        const { reason } = reasonFor(e);
        return { kind: "failed", reason, code: e.code, canRetry: e.status === 429 };
      }
      return { kind: "unknown" };
    }
  },

  async getResult(attemptId, platform): Promise<PublishResult> {
    let answer: StatusAnswer;
    try {
      answer = await callUploadPost<StatusAnswer>("GET", `/api/uploadposts/status?request_id=${enc(attemptId)}`);
    } catch (e) {
      if (e instanceof UploadPostError && e.status === 404) return { state: "not_found" };
      if (e instanceof NoAnswerError || (e instanceof UploadPostError && e.status >= 500)) {
        return { state: "publishing" }; // ask again later
      }
      throw e;
    }

    const r = answer.results?.find((x) => x.platform === platform);
    if (!r || r.status === "queued" || r.status === "processing") {
      return answer.status === "failed" && !r
        ? { state: "failed", reason: "Upload-Post could not send this post." }
        : { state: "publishing" };
    }
    // "completed" means finished, not posted: read `success` (Architecture, section 7).
    if (r.success) {
      if (r.fallback_to_inbox) {
        return {
          state: "needs_action",
          reason: "Waiting in your TikTok app. Open TikTok to finish it.",
          code: "fallback_to_inbox",
        };
      }
      return { state: "live", url: r.post_url };
    }
    const { reason, group } = reasonFor(new UploadPostError(0, r.error_code, r.message ?? "The post failed."));
    return group === "needs_action"
      ? { state: "needs_action", reason, code: r.error_code }
      : { state: "failed", reason, code: r.error_code };
  },
};
