import "server-only";

import { createHash } from "node:crypto";
import { MINUTE } from "@/lib/time";
import { facebookVideoType } from "@/platforms/facebook";
import { env } from "@/server/env";
import { readBytes } from "../files";
import { accessToken, isShared, savedRefresh } from "../tokens";
import {
  ConnectorError,
  type AccountRef,
  type ConnectedAccount,
  type PublishAnswer,
  type PublishRequest,
  type PublishResult,
  type PublisherConnector,
} from "../types";
import { appToken, DIALOG, exchange, facebookKeys, get, post, remove } from "./client";
import { failureFor, isCertain } from "./errors";
import { facebookLink, sendReel, sendVideo, videoResult } from "./video";

// Straight to Facebook Pages, with PostOne's own app. Only this folder knows Facebook's field names.
// Checked against developers.facebook.com on 29 December 2026, not yet with a real key.
//
// Everything is prepared first: photos are uploaded unpublished, videos without "finish". Then the ID of the
// attempt is saved, and one last call makes the post public. No saved ID means: that call was never made.
//   video:<ID>            a video or Reel
//   post:<ID>             a text or photo post, after Facebook's answer
//   feed:<time>:<hash>    a text or photo post before the answer. Facebook has no ID yet, so we look for its text

const SCOPES = ["pages_show_list", "pages_read_engagement", "pages_manage_posts"];
const SEND_MS = 25 * MINUTE;
/** The permission for a Page has no end date. */
const NO_END = new Date("2100-01-01T00:00:00Z");

async function ask<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (e) {
    throw e instanceof ConnectorError ? e : new ConnectorError(failureFor(e));
  }
}

const cannotRenew = async () => {
  throw new ConnectorError({ group: "connection", reason: "reconnect", code: "token_expired" });
};
const tokenOf = (account: AccountRef) => accessToken(account.id, cannotRenew);

/**
 * On your own computer Facebook takes "localhost", but not 127.0.0.1. next.config.ts sends localhost on to
 * 127.0.0.1, where the cookie of this log in is.
 */
const facebookRedirect = (uri: string) => uri.replace(/^http:\/\/127\.0\.0\.1(?=[:/])/, "http://localhost");

/** Facebook can change the spaces in a text, so they don't count. Null: nothing to look for. */
function textMark(text: string): string | null {
  const plain = text.normalize("NFC").replace(/\s+/g, "");
  return plain ? createHash("sha256").update(plain).digest("hex").slice(0, 32) : null;
}

type PageList = {
  data?: { id: string; name?: string; access_token?: string; tasks?: string[] }[];
  paging?: { cursors?: { after?: string }; next?: string };
};

async function readPages(userId: string, token: string): Promise<ConnectedAccount[]> {
  const pages: ConnectedAccount[] = [];
  let cursor: string | undefined;
  do {
    const list = await get<PageList>(`/${userId}/accounts`, token, {
      fields: "id,name,access_token,tasks",
      limit: "100",
      ...(cursor && { after: cursor }),
    });
    for (const p of list.data ?? []) {
      if (!p.access_token || !p.tasks?.includes("CREATE_CONTENT")) continue; // this person may not post there
      pages.push({
        externalId: p.id,
        name: p.name || "Facebook Page",
        tokens: { access: p.access_token, refresh: userId, accessEndsAt: NO_END, refreshEndsAt: NO_END },
      });
    }
    cursor = list.paging?.next ? list.paging.cursors?.after : undefined;
  } while (cursor && pages.length < 500);
  return pages;
}

/** Photos that nobody can see yet. Facebook deletes them after about a day if they are never used. */
async function sendPhotos(req: PublishRequest, token: string, deadline: AbortSignal): Promise<string[]> {
  const ids: string[] = [];
  for (const file of req.files) {
    const bytes = await readBytes(file, 0, file.sizeBytes - 1, deadline);
    if (!bytes) {
      throw new ConnectorError({ group: "temporary", reason: "platform_down", code: "storage_unavailable" });
    }
    const { id } = await post<{ id?: string }>(`/${req.account.externalId}/photos`, token, {
      published: "false",
      source: new Blob([bytes], { type: file.mimeType }),
    });
    if (!id) throw new ConnectorError({ group: "unknown", reason: "unknown", code: "no_photo_id" });
    ids.push(id);
  }
  return ids;
}

type Ready = { remoteId: string; makePublic: () => Promise<string | null> };

/** Everything except the last call. Nothing here can become a post. */
async function prepare(req: PublishRequest, token: string, deadline: AbortSignal): Promise<Ready> {
  const pageId = req.account.externalId;
  if (req.kind === "video") {
    const [file] = req.files;
    if (!file || !req.video) {
      throw new ConnectorError({ group: "content", reason: "file_problem", code: "no_video" });
    }
    const sendFile = facebookVideoType(req.video) === "REELS" ? sendReel : sendVideo;
    const { videoId, finish } = await sendFile({ pageId, token, file, description: req.caption, deadline });
    return { remoteId: `video:${videoId}`, makePublic: () => finish().then(() => null) };
  }
  const photos = req.kind === "photo" ? await sendPhotos(req, token, deadline) : [];
  const fields = {
    ...(req.caption && { message: req.caption }),
    ...Object.fromEntries(photos.map((id, i) => [`attached_media[${i}]`, JSON.stringify({ media_fbid: id })])),
  };
  return {
    // One minute earlier, because their clock can differ from ours.
    remoteId: `feed:${Math.floor(Date.now() / 1000) - 60}:${textMark(req.caption) ?? ""}`,
    makePublic: async () => {
      const { id } = await post<{ id?: string }>(`/${pageId}/feed`, token, fields);
      return id ? `post:${id}` : null;
    },
  };
}

const linkOf = async (postId: string, token: string) =>
  facebookLink((await get<{ permalink_url?: string }>(`/${postId}`, token, { fields: "permalink_url" })).permalink_url);

type Feed = { data?: { id: string; message?: string; permalink_url?: string }[] };

export const facebookConnector: PublisherConnector = {
  platforms: () => (facebookKeys() ? ["facebook"] : []),
  sendLimitMs: SEND_MS + 5 * MINUTE,

  connectUrl(_platform, { state, redirectUri }) {
    const keys = facebookKeys();
    if (!keys) throw new ConnectorError({ group: "ours", reason: "our_problem", code: "missing_app_id" });
    const config = env().FACEBOOK_LOGIN_CONFIG_ID;
    const url = new URL(DIALOG);
    url.search = new URLSearchParams({
      client_id: keys.id,
      redirect_uri: facebookRedirect(redirectUri),
      response_type: "code",
      state,
      // Without it, Facebook doesn't ask again for a permission that was refused before.
      auth_type: "rerequest",
      ...(config ? { config_id: config } : { scope: SCOPES.join(",") }),
    }).toString();
    return url.toString();
  },

  finishConnect: (_platform, { code, redirectUri }) =>
    ask(async () => {
      const short = await exchange({ code, redirect_uri: facebookRedirect(redirectUri) });
      // Only the Pages of a long permission have no end date.
      const token = await exchange({ grant_type: "fb_exchange_token", fb_exchange_token: short });
      const { id: userId } = await get<{ id: string }>("/me", token, { fields: "id" });
      const { data } = await get<{ data?: { permission: string; status: string }[] }>(`/${userId}/permissions`, token);
      const granted = (data ?? []).filter((p) => p.status === "granted").map((p) => p.permission);
      if (!SCOPES.every((s) => granted.includes(s))) {
        throw new ConnectorError({ group: "connection", reason: "reconnect", code: "scope_missing" });
      }
      const pages = await readPages(userId, token);
      if (!pages.length) throw new ConnectorError({ group: "connection", reason: "reconnect", code: "no_pages" });
      return pages;
    }),

  getOptions: async () => ({}),

  async publish(req): Promise<PublishAnswer> {
    let ready: Ready;
    try {
      ready = await prepare(req, await tokenOf(req.account), AbortSignal.timeout(SEND_MS));
    } catch (e) {
      // Also without an answer: nothing was made public.
      return { kind: "failed", ...failureFor(e) };
    }
    await req.starts(ready.remoteId);

    let better: string | null;
    try {
      better = await ready.makePublic();
    } catch (e) {
      return isCertain(e) ? { kind: "failed", ...failureFor(e) } : { kind: "unknown" };
    }
    if (better) await req.starts(better);
    return { kind: "accepted" };
  },

  async getResult({ account, remoteId }): Promise<PublishResult> {
    if (!remoteId) return { state: "not_found" };
    const [kind, ...rest] = remoteId.split(":");
    try {
      const token = await tokenOf(account);
      if (kind === "video") return await videoResult(rest[0], token);
      if (kind === "post") return { state: "live", url: await linkOf(rest[0], token) };

      const [since, mark] = rest;
      if (!mark) return { state: "publishing" }; // no text to look for: the creator is asked in the end
      const { data } = await get<Feed>(`/${account.externalId}/feed`, token, {
        fields: "id,message,permalink_url",
        since,
        limit: "100",
      });
      const found = data?.find((p) => textMark(p.message ?? "") === mark);
      // Not there doesn't prove that it never comes, so it is not sent again.
      return found ? { state: "live", url: facebookLink(found.permalink_url) } : { state: "publishing" };
    } catch (e) {
      const failure = failureFor(e);
      if (failure.group === "temporary") return { state: "publishing", unsure: true };
      throw new ConnectorError(failure);
    }
  },

  /** Facebook knows one permission for all Pages of a person, so it is taken back with the last Page. */
  disconnect: (account) =>
    ask(async () => {
      const userId = await savedRefresh(account.id);
      if (!userId || (await isShared(account.id, userId))) return;
      try {
        await remove(`/${userId}/permissions`, appToken());
      } catch (e) {
        // Refused: the person has removed PostOne already. No answer or a wrong key of ours: try again.
        const { group, code } = failureFor(e);
        if (group === "temporary" || code === "missing_app_id" || code === "fb_101" || code === "fb_104") throw e;
      }
    }),
};
