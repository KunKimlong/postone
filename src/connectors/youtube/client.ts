import "server-only";

import { env } from "@/server/env";

// The only file that holds Google's client secret. It never reaches the browser.

const TIMEOUT_MS = 30_000;

export function googleKeys(): { id: string; secret: string } | null {
  const { GOOGLE_CLIENT_ID: id, GOOGLE_CLIENT_SECRET: secret } = env();
  return id && secret ? { id, secret } : null;
}

export class GoogleError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code); // their message can repeat what we sent, so it is not kept
  }
}

/** No HTTP answer at all: a timeout or a lost connection. */
export class NoAnswerError extends Error {}

type Data = Record<string, unknown>;

/** YouTube says { error: { errors: [{ reason }] } }, the log in says { error: "a_word" }. */
export function errorFrom(status: number, text: string): GoogleError {
  let code: unknown;
  try {
    const { error } = JSON.parse(text) as { error?: string | { errors?: { reason?: unknown }[] } };
    code = typeof error === "string" ? error : error?.errors?.[0]?.reason;
  } catch {
    // for example an HTML error page
  }
  return new GoogleError(status, typeof code === "string" && code ? code : `http_${status}`);
}

/** `redirect: manual`, so a permission is never sent on to another address. */
export async function request(url: string, init: RequestInit): Promise<{ res: Response; text: string }> {
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
      redirect: "manual",
      ...init,
    });
    return { res, text: await res.text() }; // the connection can also be lost here
  } catch {
    throw new NoAnswerError("No answer from Google.");
  }
}

export function readJson(text: string): Data {
  try {
    const data: unknown = JSON.parse(text);
    return data && typeof data === "object" ? (data as Data) : {};
  } catch {
    return {};
  }
}

export async function callYouTube<T>(path: string, token: string): Promise<T> {
  const { res, text } = await request(`https://www.googleapis.com/youtube/v3${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw errorFrom(res.status, text);
  return readJson(text) as T;
}

/** Log in: codes and tokens. */
export async function callToken(fields: Record<string, string>): Promise<Data> {
  const keys = googleKeys();
  if (!keys) throw new GoogleError(0, "missing_client_key");
  const { res, text } = await request("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({ client_id: keys.id, client_secret: keys.secret, ...fields }),
  });
  if (!res.ok) throw errorFrom(res.status, text);
  return readJson(text);
}

export async function revoke(token: string): Promise<void> {
  const { res, text } = await request("https://oauth2.googleapis.com/revoke", {
    method: "POST",
    body: new URLSearchParams({ token }),
  });
  if (!res.ok) throw errorFrom(res.status, text);
}
