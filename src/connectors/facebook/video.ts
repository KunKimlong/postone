import "server-only";

import { readBytes } from "../files";
import { ConnectorError, type MediaFile, type PublishResult } from "../types";
import { FacebookError, get, GRAPH_VIDEO, NoAnswerError, post, send } from "./client";

// A video in three steps: start, send the file, finish. Only "finish" makes it public, so everything that goes
// wrong before it is certainly "not posted".

const MAX_PIECE = 64 * 1024 * 1024;
const TRIES = 3;

const storageDown = () =>
  new ConnectorError({ group: "temporary", reason: "platform_down", code: "storage_unavailable" });
const strange = (code: string) => new ConnectorError({ group: "unknown", reason: "unknown", code });

export type ReadyVideo = { videoId: string; finish: () => Promise<unknown> };
type Input = { pageId: string; token: string; file: MediaFile; description: string; deadline: AbortSignal };

/** A vertical video of 3 to 90 seconds. */
export async function sendReel({ pageId, token, file, description, deadline }: Input): Promise<ReadyVideo> {
  const path = `/${pageId}/video_reels`;
  const { video_id: videoId, upload_url: url } = await post<{ video_id?: string; upload_url?: string }>(path, token, {
    upload_phase: "start",
  });
  if (!videoId || !url || !isUploadAddress(url)) throw strange("no_upload_address");

  // Straight from our storage to Facebook, without keeping the whole file in memory.
  const source = await fetch(await file.link(), { signal: deadline }).catch(() => null);
  if (!source?.ok || !source.body) throw storageDown();
  const answer = await send(url, {
    method: "POST",
    headers: {
      Authorization: `OAuth ${token}`,
      offset: "0",
      file_size: String(file.sizeBytes),
      "Content-Length": String(file.sizeBytes),
      "Content-Type": "application/octet-stream",
    },
    body: source.body,
    duplex: "half",
    signal: deadline,
  });
  if (answer.success !== true) throw strange("upload_not_confirmed");
  return {
    videoId,
    finish: () =>
      post(path, token, { upload_phase: "finish", video_id: videoId, video_state: "PUBLISHED", description }),
  };
}

function isUploadAddress(url: string): boolean {
  try {
    const { protocol, hostname } = new URL(url);
    return protocol === "https:" && hostname.endsWith(".facebook.com");
  } catch {
    return false;
  }
}

type Piece = { video_id?: string; upload_session_id?: string; start_offset?: string; end_offset?: string };

/** Every other video. Facebook says which bytes it wants next. */
export async function sendVideo({ pageId, token, file, description, deadline }: Input): Promise<ReadyVideo> {
  const path = `/${pageId}/videos`;
  const call = (fields: Record<string, string | Blob>, signal?: AbortSignal) =>
    post<Piece>(path, token, fields, { base: GRAPH_VIDEO, signal });

  const started = await call({ upload_phase: "start", file_size: String(file.sizeBytes) });
  const { video_id: videoId, upload_session_id: session } = started;
  if (!videoId || !session) throw strange("no_upload_session");

  let [from, to] = [Number(started.start_offset), Number(started.end_offset)];
  while (from !== to) {
    const makesSense = from >= 0 && to > from && to <= file.sizeBytes && to - from <= MAX_PIECE;
    if (!makesSense) throw strange("strange_offsets");
    const bytes = await readBytes(file, from, to - 1, deadline);
    if (!bytes) throw storageDown();
    const fields = {
      upload_phase: "transfer",
      upload_session_id: session,
      start_offset: String(from),
      video_file_chunk: new Blob([bytes]),
    };
    let next: Piece | undefined;
    for (let attempt = 1; !next; attempt++) {
      try {
        next = await call(fields, deadline);
      } catch (e) {
        const canRepeat = e instanceof NoAnswerError || (e instanceof FacebookError && e.status >= 500);
        if (!canRepeat || attempt === TRIES || deadline.aborted) throw e;
      }
    }
    const [newFrom, newTo] = [Number(next.start_offset), Number(next.end_offset)];
    if (!(newFrom > from)) throw strange("strange_offsets"); // no progress: don't go on for ever
    [from, to] = [newFrom, newTo];
  }
  if (from !== file.sizeBytes) throw strange("strange_offsets");
  return {
    videoId,
    finish: () => call({ upload_phase: "finish", upload_session_id: session, description }),
  };
}

type Phase = { status?: string; publish_status?: string };
type Status = { status?: { video_status?: string; processing_phase?: Phase; publishing_phase?: Phase } };

export async function videoResult(videoId: string, token: string): Promise<PublishResult> {
  const { status } = await get<Status>(`/${videoId}`, token, { fields: "status" });
  const { video_status: video, processing_phase: processing, publishing_phase: publishing } = status ?? {};
  if (video === "error" || video === "upload_failed" || video === "expired" || processing?.status === "error") {
    return { state: "failed", group: "content", reason: "file_problem", code: `video_${video ?? "error"}` };
  }
  if (publishing?.status === "error" || publishing?.publish_status === "error") {
    return { state: "failed", group: "content", reason: "content_rejected", code: "publishing_error" };
  }
  const live = publishing ? publishing.publish_status === "published" : video === "ready";
  if (!live) return { state: "publishing" };
  const link = await get<{ permalink_url?: string }>(`/${videoId}`, token, { fields: "permalink_url" }).catch(
    () => null,
  );
  return { state: "live", url: facebookLink(link?.permalink_url) ?? `https://www.facebook.com/${videoId}` };
}

/** Facebook gives a whole address, or only the part after facebook.com. */
export function facebookLink(link: string | undefined): string | undefined {
  if (!link) return undefined;
  const url = new URL(link, "https://www.facebook.com");
  return url.protocol === "https:" && url.hostname.endsWith("facebook.com") ? url.toString() : undefined;
}
