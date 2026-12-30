import "server-only";

import { after, MINUTE } from "@/lib/time";
import { accessToken, savedRefresh } from "../tokens";
import {
  ConnectorError,
  type AccountRef,
  type PublishAnswer,
  type PublishRequest,
  type PublishResult,
  type PublisherConnector,
  type Tokens,
} from "../types";
import { callToken, callYouTube, errorFrom, googleKeys, request, revoke } from "./client";
import { failureFor, failureOfVideo } from "./errors";
import { askSession, isUploadAddress, uploadVideo } from "./upload";

// Straight to YouTube, with PostOne's own Google project. Only this folder knows YouTube's field names.
// Checked against developers.google.com on 29 December 2026, not yet with a real key.
//
// The saved ID of an attempt is first the upload address, then the ID of the video.

const SCOPES = ["https://www.googleapis.com/auth/youtube.upload", "https://www.googleapis.com/auth/youtube.readonly"];
const SEND_MS = 25 * MINUTE;
/** Long after our last request ended. Then nobody sends the missing part of the video any more. */
const UPLOAD_OVER_MS = 10 * MINUTE;
const NO_END = new Date("2100-01-01T00:00:00Z");

/** Turns their errors into ours, so nothing outside this folder sees a Google error. */
async function ask<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (e) {
    throw e instanceof ConnectorError ? e : new ConnectorError(failureFor(e));
  }
}

/** Google gives the refresh token only at the first log in. Later answers keep the old one. */
function readTokens(data: Record<string, unknown>, oldRefresh?: string): Tokens {
  const now = new Date();
  const access = data.access_token;
  const refresh = data.refresh_token ?? oldRefresh;
  if (typeof access !== "string" || typeof refresh !== "string" || !access || !refresh) {
    throw new ConnectorError({ group: "unknown", reason: "unknown", code: "no_token_in_answer" });
  }
  const refreshSeconds = Number(data.refresh_token_expires_in) || 0;
  return {
    access,
    refresh,
    accessEndsAt: after(now, (Number(data.expires_in) || 0) * 1000),
    refreshEndsAt: refreshSeconds ? after(now, refreshSeconds * 1000) : NO_END,
  };
}

const renew = (refresh: string) =>
  ask(async () => readTokens(await callToken({ grant_type: "refresh_token", refresh_token: refresh }), refresh));
const tokenOf = (account: AccountRef) => accessToken(account.id, renew);

function videoInfo(req: Pick<PublishRequest, "caption" | "target">) {
  if (req.target.platform !== "youtube") throw new Error("Not a YouTube post.");
  const o = req.target.options;
  return {
    snippet: { title: o.title.trim(), description: req.caption },
    status: { privacyStatus: o.privacy, selfDeclaredMadeForKids: o.madeForKids },
    // Without it, YouTube doesn't know the creator's answer: "no" must be sent too.
    paidProductPlacementDetails: { hasPaidProductPlacement: o.paidPromotion },
  };
}

type Channels = { items?: { id: string; snippet?: { title?: string } }[] };
type Videos = {
  items?: { status?: { uploadStatus?: string; failureReason?: string; rejectionReason?: string } }[];
};

async function startUpload(req: PublishRequest, token: string): Promise<string> {
  const info = videoInfo(req);
  const [file] = req.files;
  const url = `https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=${Object.keys(info).join(",")}`;
  const { res, text } = await request(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json; charset=UTF-8",
      "X-Upload-Content-Length": String(file.sizeBytes),
      "X-Upload-Content-Type": file.mimeType,
    },
    body: JSON.stringify(info),
  });
  if (!res.ok) throw errorFrom(res.status, text);
  const address = res.headers.get("location") ?? "";
  if (!isUploadAddress(address)) {
    throw new ConnectorError({ group: "unknown", reason: "unknown", code: "no_upload_address" });
  }
  return address;
}

export const youtubeConnector: PublisherConnector = {
  platforms: () => (googleKeys() ? ["youtube"] : []),
  sendLimitMs: SEND_MS + 5 * MINUTE,

  connectUrl(_platform, { state, redirectUri }) {
    const keys = googleKeys();
    if (!keys) throw new ConnectorError({ group: "ours", reason: "our_problem", code: "missing_client_key" });
    const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    url.search = new URLSearchParams({
      client_id: keys.id,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: SCOPES.join(" "),
      state,
      access_type: "offline",
      // "consent": otherwise Google gives no refresh token when somebody connects again.
      prompt: "consent select_account",
    }).toString();
    return url.toString();
  },

  finishConnect: (_platform, { code, redirectUri }) =>
    ask(async () => {
      const data = await callToken({ grant_type: "authorization_code", code, redirect_uri: redirectUri });
      // The creator can untick a permission on Google's page.
      const granted = String(data.scope).split(" ");
      if (!SCOPES.every((s) => granted.includes(s))) {
        throw new ConnectorError({ group: "connection", reason: "reconnect", code: "scope_missing" });
      }
      const tokens = readTokens(data);
      const { items } = await callYouTube<Channels>("/channels?part=snippet&mine=true", tokens.access);
      const channel = items?.[0];
      if (!channel) throw new ConnectorError({ group: "connection", reason: "reconnect", code: "no_channel" });
      return [{ externalId: channel.id, name: channel.snippet?.title || "YouTube", tokens }];
    }),

  getOptions: async () => ({}),

  async publish(req): Promise<PublishAnswer> {
    const [file] = req.files;
    if (req.kind !== "video" || !file) {
      return { kind: "failed", group: "content", reason: "file_problem", code: "only_video" };
    }
    let address: string;
    try {
      address = await startUpload(req, await tokenOf(req.account));
    } catch (e) {
      // Also without an answer: no part of the video was sent, so there is no video.
      return { kind: "failed", ...failureFor(e) };
    }
    await req.starts(address);

    const upload = await uploadVideo(address, () => tokenOf(req.account), file, AbortSignal.timeout(SEND_MS));
    switch (upload.state) {
      case "done":
        await req.starts(upload.videoId);
        return { kind: "accepted" };
      case "unknown":
        return { kind: "unknown" };
      case "refused": {
        const failure = failureFor(upload.error);
        // After the last byte, only a clear "no" to the video itself proves that there is no video.
        const certain = !upload.sentLast || failure.group === "content" || failure.group === "limit";
        return certain ? { kind: "failed", ...failure } : { kind: "unknown" };
      }
      case "storage":
        return { kind: "failed", group: "temporary", reason: "platform_down", code: "storage_unavailable" };
      case "stopped":
        return { kind: "failed", group: "temporary", reason: "platform_down", code: "upload_stopped" };
    }
  },

  async getResult({ account, remoteId, sentAt, sizeBytes }, now = new Date()): Promise<PublishResult> {
    if (!remoteId) return { state: "not_found" };
    try {
      const token = await tokenOf(account);
      let videoId = remoteId;
      if (isUploadAddress(remoteId)) {
        const session = await askSession(remoteId, token, sizeBytes);
        if (session.state === "incomplete") {
          const over = now.getTime() - sentAt.getTime() > UPLOAD_OVER_MS;
          return over ? { state: "not_found" } : { state: "publishing", unsure: true };
        }
        if (session.state === "no_answer") return { state: "publishing", unsure: true };
        if (session.state === "refused") {
          const failure = failureFor(session.error);
          const certain = failure.group === "content" || failure.group === "limit";
          if (certain) return { state: "failed", ...failure };
          throw new ConnectorError(failure); // also an address that has ended: we can't know what became of it
        }
        videoId = session.videoId;
      }
      const { items } = await callYouTube<Videos>(`/videos?part=status&id=${encodeURIComponent(videoId)}`, token);
      const status = items?.[0]?.status;
      switch (status?.uploadStatus) {
        case "processed":
          return { state: "live", url: `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}` };
        case "deleted":
          return { state: "live" }; // it was posted, and the creator deleted it
        case "failed":
          return { state: "failed", ...failureOfVideo(status.failureReason ?? "failed") };
        case "rejected":
          return { state: "failed", ...failureOfVideo(status.rejectionReason ?? "rejected") };
        default:
          return { state: "publishing" };
      }
    } catch (e) {
      const failure = failureFor(e);
      if (failure.group === "temporary") return { state: "publishing", unsure: true }; // we learned nothing
      throw new ConnectorError(failure);
    }
  },

  disconnect: (account) =>
    ask(async () => {
      const refresh = await savedRefresh(account.id);
      if (!refresh) return;
      try {
        await revoke(refresh);
      } catch (e) {
        // Refused: the permission has ended already. No answer: try again.
        if (failureFor(e).group === "temporary") throw e;
      }
    }),
};
