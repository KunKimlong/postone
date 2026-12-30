import "server-only";

import { setTimeout as sleep } from "node:timers/promises";
import { readBytes } from "../files";
import type { MediaFile } from "../types";
import { errorFrom, readJson, request, type GoogleError } from "./client";

// One upload address makes at most one video, and YouTube says which bytes it has. So a piece can be sent again
// after a lost answer, also the last one: that never makes a second video.

const PIECE = 10 * 1024 * 1024; // must be a multiple of 256 KB
const TRIES = 4;

/** What YouTube has of this video. */
export type Session =
  | { state: "done"; videoId: string }
  | { state: "incomplete"; next: number } // the first byte that is missing
  | { state: "refused"; error: GoogleError }
  | { state: "no_answer" };

/** The address comes from YouTube's answer. The permission goes only to Google. */
export function isUploadAddress(url: string): boolean {
  try {
    const { protocol, hostname } = new URL(url);
    return protocol === "https:" && hostname.endsWith(".googleapis.com");
  } catch {
    return false;
  }
}

async function put(url: string, headers: Record<string, string>, body?: ArrayBuffer, signal?: AbortSignal) {
  let answer: Awaited<ReturnType<typeof request>>;
  try {
    answer = await request(url, { method: "PUT", headers, body, ...(signal && { signal }) });
  } catch {
    return { state: "no_answer" } as const;
  }
  const { res, text } = answer;
  if (res.status === 308) {
    const last = /-(\d+)$/.exec(res.headers.get("range") ?? "")?.[1];
    return { state: "incomplete", next: last === undefined ? 0 : Number(last) + 1 } as const;
  }
  if (res.ok) {
    const { id } = readJson(text);
    return typeof id === "string" && id ? ({ state: "done", videoId: id } as const) : ({ state: "no_answer" } as const);
  }
  if (res.status >= 500 || res.status === 429) return { state: "no_answer" } as const;
  return { state: "refused", error: errorFrom(res.status, text) } as const;
}

/** Asks without sending anything. After the last byte arrived, YouTube repeats its first answer. */
export const askSession = (url: string, token: string, size: number): Promise<Session> =>
  put(url, { Authorization: `Bearer ${token}`, "Content-Range": `bytes */${size}` });

export type Upload =
  | { state: "done"; videoId: string }
  | { state: "refused"; error: GoogleError; sentLast: boolean }
  | { state: "stopped" } // the last byte was never sent, so there is no video
  | { state: "storage" }
  | { state: "unknown" };

/** `token` is asked for each piece: a permission lasts 1 hour, and a big video can be slow. */
export async function uploadVideo(
  url: string,
  getToken: () => Promise<string>,
  file: MediaFile,
  deadline: AbortSignal,
): Promise<Upload> {
  const size = file.sizeBytes;
  let next = 0;
  let failures = 0;
  let sentLast = false;
  const stop = (): Upload => ({ state: sentLast ? "unknown" : "stopped" });

  while (!deadline.aborted) {
    const last = Math.min(next + PIECE, size) - 1;
    const body = await readBytes(file, next, last, deadline);
    if (!body) return deadline.aborted || sentLast ? stop() : { state: "storage" };
    const token = await getToken().catch(() => null);
    if (!token) return stop();
    if (last === size - 1) sentLast = true;
    const headers = {
      Authorization: `Bearer ${token}`,
      "Content-Type": file.mimeType,
      "Content-Range": `bytes ${next}-${last}/${size}`,
    };
    let answer: Session = await put(url, headers, body, deadline);
    while (answer.state === "no_answer") {
      if (++failures >= TRIES || deadline.aborted) return stop();
      await sleep(1_000 * 2 ** (failures - 1));
      answer = await askSession(url, token, size);
    }
    if (answer.state === "done") return answer;
    if (answer.state === "refused") return { ...answer, sentLast };
    if (answer.next > next && answer.next < size) {
      next = answer.next;
      failures = 0;
    } else if (++failures >= TRIES) {
      return stop();
    }
  }
  return stop();
}
