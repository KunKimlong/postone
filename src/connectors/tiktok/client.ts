import "server-only";

import { env } from "@/server/env";

// The only file that holds TikTok's client secret. It never reaches the browser.

const API = "https://open.tiktokapis.com";
const TIMEOUT_MS = 30_000;

export function tiktokKeys(): { key: string; secret: string } | null {
  const { TIKTOK_CLIENT_KEY: key, TIKTOK_CLIENT_SECRET: secret } = env();
  return key && secret ? { key, secret } : null;
}

export class TikTokError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code); // their message can repeat what we sent, so it is not kept
  }
}

/** No HTTP answer at all: a timeout or a lost connection. */
export class NoAnswerError extends Error {}

async function request(url: string, init: RequestInit): Promise<{ status: number; data: Record<string, unknown> }> {
  let status: number;
  let text: string;
  try {
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
    status = res.status;
    text = await res.text(); // the connection can also be lost here
  } catch {
    throw new NoAnswerError("No answer from TikTok.");
  }
  // Post IDs have 19 digits. JavaScript would round them, so they become text first.
  const safe = text.replace(
    /("publicaly_available_post_id"\s*:\s*\[)([^\]]*)\]/,
    (_all, start: string, ids: string) => {
      return `${start}${(ids.match(/\d+/g) ?? []).map((id) => `"${id}"`).join(",")}]`;
    },
  );
  try {
    const data: unknown = safe ? JSON.parse(safe) : {};
    return { status, data: data && typeof data === "object" ? (data as Record<string, unknown>) : {} };
  } catch {
    return { status, data: {} }; // for example an HTML error page
  }
}

/** The normal API. Some errors come with HTTP status 200, so error.code decides. */
export async function callTikTok<T>(method: "GET" | "POST", path: string, token: string, json?: unknown): Promise<T> {
  const { status, data } = await request(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json; charset=UTF-8" },
    body: json === undefined ? undefined : JSON.stringify(json),
  });
  const code = (data.error as { code?: unknown } | undefined)?.code;
  if (status < 200 || status >= 300 || code !== "ok") {
    throw new TikTokError(status, typeof code === "string" && code !== "ok" ? code : `http_${status}`);
  }
  return data.data as T;
}

/** Log in: codes and tokens. Here `error` is a word, not an object. */
export async function callOAuth(path: string, fields: Record<string, string>): Promise<Record<string, unknown>> {
  const keys = tiktokKeys();
  if (!keys) throw new TikTokError(0, "missing_client_key");
  const { status, data } = await request(`${API}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", "Cache-Control": "no-cache" },
    body: new URLSearchParams({ client_key: keys.key, client_secret: keys.secret, ...fields }),
  });
  if (status < 200 || status >= 300 || data.error) {
    throw new TikTokError(status, typeof data.error === "string" ? data.error : `http_${status}`);
  }
  return data;
}
