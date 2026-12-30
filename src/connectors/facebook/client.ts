import "server-only";

import { createHmac } from "node:crypto";
import { env } from "@/server/env";

// The only file that holds the Facebook app secret. It never reaches the browser.

const VERSION = "v27.0";
const GRAPH = `https://graph.facebook.com/${VERSION}`;
/** Pieces of a video go to their own server. */
export const GRAPH_VIDEO = `https://graph-video.facebook.com/${VERSION}`;
export const DIALOG = `https://www.facebook.com/${VERSION}/dialog/oauth`;
const TIMEOUT_MS = 30_000;

export function facebookKeys(): { id: string; secret: string } | null {
  const { FACEBOOK_APP_ID: id, FACEBOOK_APP_SECRET: secret } = env();
  return id && secret ? { id, secret } : null;
}
function requireKeys(): { id: string; secret: string } {
  const keys = facebookKeys();
  if (!keys) throw new FacebookError(0, 0, 0, "missing_app_id");
  return keys;
}
/** PostOne itself, not a creator. */
export function appToken(): string {
  const { id, secret } = requireKeys();
  return `${id}|${secret}`;
}

export class FacebookError extends Error {
  constructor(
    readonly status: number,
    readonly code: number, // 0: Facebook gave no code
    readonly subcode: number,
    readonly label: string = `fb_${code || `http_${status}`}${subcode ? `_${subcode}` : ""}`,
  ) {
    super(label); // their message can repeat what we sent, so it is not kept
  }
}

/** No HTTP answer at all: a timeout or a lost connection. */
export class NoAnswerError extends Error {}

type Fields = Record<string, string | Blob>;

/** Proves that the call comes from our server: a stolen permission alone can't be used. */
const proof = (token: string) => createHmac("sha256", requireKeys().secret).update(token).digest("hex");

export async function send(url: string, init: RequestInit & { duplex?: "half" }): Promise<Record<string, unknown>> {
  let status: number;
  let text: string;
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
      redirect: "manual",
      ...init,
    });
    status = res.status;
    text = await res.text(); // the connection can also be lost here
  } catch {
    throw new NoAnswerError("No answer from Facebook.");
  }
  let data: Record<string, unknown> = {};
  try {
    const read: unknown = JSON.parse(text);
    if (read && typeof read === "object") data = read as Record<string, unknown>;
  } catch {
    // for example an HTML error page
  }
  if (status < 200 || status >= 300 || data.error) {
    const e = (data.error ?? {}) as { code?: unknown; error_subcode?: unknown };
    throw new FacebookError(status, Number(e.code) || 0, Number(e.error_subcode) || 0);
  }
  return data;
}

export async function get<T>(path: string, token: string, fields: Record<string, string> = {}): Promise<T> {
  const query = new URLSearchParams({ ...fields, access_token: token, appsecret_proof: proof(token) });
  return (await send(`${GRAPH}${path}?${query}`, {})) as T;
}

/** The permission is in the body, not in the address. */
export async function post<T>(
  path: string,
  token: string,
  fields: Fields,
  { base = GRAPH, signal }: { base?: string; signal?: AbortSignal } = {},
): Promise<T> {
  const body = new FormData();
  for (const [name, value] of Object.entries({ ...fields, access_token: token, appsecret_proof: proof(token) })) {
    body.append(name, value);
  }
  return (await send(`${base}${path}`, { method: "POST", body, ...(signal && { signal }) })) as T;
}

export async function remove(path: string, token: string): Promise<void> {
  const query = new URLSearchParams({ access_token: token, appsecret_proof: proof(token) });
  await send(`${GRAPH}${path}?${query}`, { method: "DELETE" });
}

/** Log in: a code, or a short permission, becomes a permission. */
export async function exchange(fields: Record<string, string>): Promise<string> {
  const { id, secret } = requireKeys();
  const query = new URLSearchParams({ client_id: id, client_secret: secret, ...fields });
  const { access_token: token } = await send(`${GRAPH}/oauth/access_token?${query}`, {});
  if (typeof token !== "string" || !token) throw new FacebookError(200, 0, 0, "no_token_in_answer");
  return token;
}
