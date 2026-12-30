import "server-only";

import { randomUUID } from "node:crypto";
import { env } from "@/server/env";
import { log } from "@/server/log";

// Cloudflare Turnstile: is it a person or a robot? Off while the two TURNSTILE_ settings are empty.

const VERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
export const HUMAN_HEADER = "x-human-check";
/** Cloudflare's own keys for tests. Their answer always has the website "example.com". */
const TEST_SECRET = /^[123]x0+AA$/;

type Answer = { success: boolean; hostname?: string; "error-codes"?: string[] };

async function ask(body: Record<string, string>): Promise<Answer> {
  const request = async () => {
    const res = await fetch(VERIFY, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5_000),
    });
    if (res.status >= 500) throw new Error("no answer");
    return (await res.json()) as Answer;
  };
  return request().catch(request); // once more. The same idempotency_key, so the token isn't "used" already
}

/** If Cloudflare doesn't answer, the answer is no. To log in anyway, empty the two settings and restart. */
export async function isHuman(headers: Headers, address: string): Promise<boolean> {
  const { TURNSTILE_SECRET_KEY: secret, APP_URL } = env();
  if (!secret) return true;
  const token = headers.get(HUMAN_HEADER);
  if (!token || token.length > 2048) return false;
  try {
    const answer = await ask({
      secret,
      response: token,
      idempotency_key: randomUUID(),
      ...(address.includes("/") || address === "local" ? {} : { remoteip: address }),
    });
    if (answer.success) return TEST_SECRET.test(secret) || answer.hostname === new URL(APP_URL).hostname;
    log.info({ codes: answer["error-codes"] }, "human check refused");
  } catch {
    log.error("Cloudflare Turnstile doesn't answer, nobody can log in");
  }
  return false;
}
