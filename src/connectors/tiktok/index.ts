import "server-only";

import { createHash } from "node:crypto";
import { after, MINUTE } from "@/lib/time";
import { env } from "@/server/env";
import { accessToken } from "../tokens";
import {
  ConnectorError,
  type AccountRef,
  type PublishAnswer,
  type PublishRequest,
  type PublishResult,
  type PublisherConnector,
  type Tokens,
} from "../types";
import { callOAuth, callTikTok, TikTokError, tiktokKeys } from "./client";
import { failureFor } from "./errors";
import { pieces, uploadVideo } from "./upload";

// Straight to TikTok, with PostOne's own app. Only this folder knows TikTok's field names.
// Checked against developers.tiktok.com on 28 December 2026, not yet with a real key.
//
// Photos are not possible yet: TikTok fetches them itself, from an address on a domain that we own and proved.

const SCOPES = ["user.info.basic", "video.publish"];
const SEND_MS = 25 * MINUTE;
/** TikTok's upload address works for 1 hour. After that, a video that isn't complete can never be posted. */
export const UPLOAD_ENDS_MS = 65 * MINUTE;

const isApproved = () => env().TIKTOK_APP_APPROVED === "yes";

type CreatorInfo = {
  creator_nickname?: string;
  creator_username?: string;
  privacy_level_options?: string[];
  comment_disabled?: boolean;
  duet_disabled?: boolean;
  stitch_disabled?: boolean;
  max_video_post_duration_sec?: number;
};
type PostStatus = {
  status?: string;
  fail_reason?: string;
  publicaly_available_post_id?: string[];
  uploaded_bytes?: number;
};

/** Turns their errors into ours, so nothing outside this folder sees a TikTok error. */
async function ask<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (e) {
    throw e instanceof ConnectorError ? e : new ConnectorError(failureFor(e));
  }
}

function readTokens(data: Record<string, unknown>): Tokens {
  const now = new Date();
  const { access_token: access, refresh_token: refresh } = data;
  if (typeof access !== "string" || typeof refresh !== "string" || !access || !refresh) {
    throw new ConnectorError({ group: "unknown", reason: "unknown", code: "no_token_in_answer" });
  }
  const ends = (seconds: unknown) => after(now, (Number(seconds) || 0) * 1000);
  return { access, refresh, accessEndsAt: ends(data.expires_in), refreshEndsAt: ends(data.refresh_expires_in) };
}

const renew = (refresh: string) =>
  ask(async () =>
    readTokens(await callOAuth("/v2/oauth/token/", { grant_type: "refresh_token", refresh_token: refresh })),
  );
const tokenOf = (account: AccountRef) => accessToken(account.id, renew);
const creatorInfo = (token: string) => callTikTok<CreatorInfo>("POST", "/v2/post/publish/creator_info/query/", token);

/** TikTok calls an app on your own computer a "desktop" app. Only that kind may use http and needs PKCE. */
const isLocal = (redirectUri: string) => ["127.0.0.1", "localhost"].includes(new URL(redirectUri).hostname);

export function postInfo(req: Pick<PublishRequest, "caption" | "target">) {
  if (req.target.platform !== "tiktok") throw new Error("Not a TikTok post.");
  const o = req.target.options;
  return {
    title: req.caption,
    privacy_level: o.privacy,
    disable_comment: !o.allowComments,
    disable_duet: !o.allowDuet,
    disable_stitch: !o.allowStitch,
    brand_content_toggle: o.paidPromotion,
    brand_organic_toggle: o.ownBrand,
  };
}

export const tiktokConnector: PublisherConnector = {
  platforms: () => (tiktokKeys() ? ["tiktok"] : []),
  sendLimitMs: SEND_MS + 5 * MINUTE,

  connectUrl(_platform, { state, verifier, redirectUri }) {
    const keys = tiktokKeys();
    if (!keys) throw new ConnectorError({ group: "ours", reason: "our_problem", code: "missing_client_key" });
    const url = new URL("https://www.tiktok.com/v2/auth/authorize/");
    url.search = new URLSearchParams({
      client_key: keys.key,
      response_type: "code",
      scope: SCOPES.join(","),
      redirect_uri: redirectUri,
      state,
      ...(isLocal(redirectUri) && {
        // Hex, not the usual base64url: TikTok's own rule.
        code_challenge: createHash("sha256").update(verifier).digest("hex"),
        code_challenge_method: "S256",
      }),
    }).toString();
    return url.toString();
  },

  finishConnect: (_platform, { code, verifier, redirectUri }) =>
    ask(async () => {
      const data = await callOAuth("/v2/oauth/token/", {
        grant_type: "authorization_code",
        code,
        redirect_uri: redirectUri,
        ...(isLocal(redirectUri) && { code_verifier: verifier }),
      });
      const tokens = readTokens(data);
      // The creator can switch off a permission on TikTok's page.
      if (!String(data.scope).split(",").includes("video.publish")) {
        throw new ConnectorError({ group: "connection", reason: "reconnect", code: "scope_missing" });
      }
      const { user } = await callTikTok<{ user: { open_id: string; display_name?: string } }>(
        "GET",
        "/v2/user/info/?fields=open_id,display_name",
        tokens.access,
      );
      return [{ externalId: user.open_id, name: user.display_name || "TikTok", tokens }];
    }),

  getOptions: (account) =>
    ask(async () => {
      const r = await creatorInfo(await tokenOf(account));
      const all = r.privacy_level_options ?? [];
      return {
        tiktok: {
          nickname: r.creator_nickname || undefined,
          privacyOptions: isApproved() ? all : all.filter((p) => p === "SELF_ONLY"),
          maxVideoSeconds: r.max_video_post_duration_sec,
          commentsOff: Boolean(r.comment_disabled),
          duetOff: Boolean(r.duet_disabled),
          stitchOff: Boolean(r.stitch_disabled),
          onlyPrivate: !isApproved(),
        },
      };
    }),

  async publish(req): Promise<PublishAnswer> {
    const [file] = req.files;
    if (req.kind !== "video" || !file) {
      return { kind: "failed", group: "content", reason: "file_problem", code: "only_video" };
    }
    const { chunkSize, ranges } = pieces(file.sizeBytes);
    let started: { publish_id: string; upload_url: string };
    try {
      const token = await tokenOf(req.account);
      started = await callTikTok("POST", "/v2/post/publish/video/init/", token, {
        post_info: postInfo(req),
        source_info: {
          source: "FILE_UPLOAD",
          video_size: file.sizeBytes,
          chunk_size: chunkSize,
          total_chunk_count: ranges.length,
        },
      });
    } catch (e) {
      // Also without an answer: no part of the video was sent, so nothing can be posted.
      return { kind: "failed", ...failureFor(e) };
    }
    await req.starts(started.publish_id);

    switch (await uploadVideo(started.upload_url, file, AbortSignal.timeout(SEND_MS))) {
      case "done":
        return { kind: "accepted" };
      case "unknown":
        return { kind: "unknown" };
      case "storage":
        return { kind: "failed", group: "temporary", reason: "platform_down", code: "storage_unavailable" };
      case "stopped":
        return { kind: "failed", group: "temporary", reason: "platform_down", code: "upload_stopped" };
    }
  },

  async getResult({ account, remoteId, sentAt, sizeBytes }, now = new Date()): Promise<PublishResult> {
    if (!remoteId) return { state: "not_found" };
    let r: PostStatus;
    let token: string;
    try {
      token = await tokenOf(account);
      r = await callTikTok<PostStatus>("POST", "/v2/post/publish/status/fetch/", token, { publish_id: remoteId });
    } catch (e) {
      const failure = failureFor(e);
      if (failure.group === "temporary") return { state: "publishing" }; // ask again later
      throw new ConnectorError(failure);
    }
    switch (r.status) {
      case "PUBLISH_COMPLETE": {
        // The ID comes only for a public post, after TikTok checked it.
        const id = r.publicaly_available_post_id?.[0];
        const name = id && (await creatorInfo(token).catch(() => null))?.creator_username;
        return {
          state: "live",
          url: name ? `https://www.tiktok.com/@${encodeURIComponent(name)}/video/${id}` : undefined,
        };
      }
      case "SEND_TO_USER_INBOX":
        return { state: "in_tiktok_app" };
      case "FAILED": {
        const code = r.fail_reason ?? "failed";
        const failure = failureFor(new TikTokError(0, code));
        return { state: "failed", ...failure };
      }
      case "PROCESSING_UPLOAD": {
        // A worker stopped in the middle. Once the upload address has ended, the rest can never arrive.
        const incomplete = r.uploaded_bytes !== undefined && r.uploaded_bytes < sizeBytes;
        const ended = now.getTime() - sentAt.getTime() > UPLOAD_ENDS_MS;
        return { state: incomplete && ended ? "not_found" : "publishing" };
      }
      default:
        return { state: "publishing" };
    }
  },

  disconnect: (account) =>
    ask(async () => {
      let token: string;
      try {
        token = await tokenOf(account);
      } catch (e) {
        if (failureFor(e).group === "connection") return; // the permission has ended already
        throw e;
      }
      try {
        await callOAuth("/v2/oauth/revoke/", { token });
      } catch (e) {
        // Refused: the token no longer works. No answer or a wrong key of ours: try again.
        const { group, code } = failureFor(e);
        if (group === "temporary" || code === "invalid_client" || code === "missing_client_key") throw e;
      }
    }),
};
