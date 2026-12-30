import { createHmac } from "node:crypto";
import { Redis } from "ioredis";
import { db } from "@/db";
import { claimInvitation, createInvitation } from "@/core/access/invitations";
import { auth } from "@/server/auth";

// Logs in with the real log in code, like a browser does.

export const SITE = "http://127.0.0.1:5000";
export const PASSWORD = "a long password";

let visitor = 0;
/** Another IP address for the next calls, so the limit per IP doesn't stop a test. */
export const newVisitor = () => `10.0.${++visitor >> 8}.${visitor & 255}`;

export async function clearLimits() {
  const redis = new Redis(process.env.REDIS_URL!);
  await redis.flushdb();
  redis.disconnect();
}

export const jsonRequest = (path: string, body: unknown, headers: Record<string, string> = {}, method = "POST") =>
  new Request(`${SITE}${path}`, {
    method,
    headers: {
      host: "127.0.0.1:5000",
      origin: SITE,
      "x-postone": "1",
      "content-type": "application/json",
      ...headers,
    },
    body: JSON.stringify(body),
  });

export function cookiesOf(res: Response, before = ""): string {
  const jar = new Map(
    before
      .split("; ")
      .filter(Boolean)
      .map((c) => [c.slice(0, c.indexOf("=")), c]),
  );
  for (const line of res.headers.getSetCookie()) {
    const pair = line.split(";")[0];
    const name = pair.slice(0, pair.indexOf("="));
    if (/max-age=0/i.test(line)) jar.delete(name);
    else jar.set(name, pair);
  }
  return [...jar.values()].join("; ");
}

export async function callAuth(path: string, body: unknown, options: { cookie?: string; ip?: string } = {}) {
  const res = await auth().handler(
    jsonRequest(`/api/auth${path}`, body, {
      "x-forwarded-for": options.ip ?? newVisitor(),
      ...(options.cookie ? { cookie: options.cookie } : {}),
    }),
  );
  const data = (await res
    .clone()
    .json()
    .catch(() => null)) as Record<string, unknown> | null;
  return { status: res.status, data, cookie: cookiesOf(res, options.cookie) };
}

export const signIn = (email: string, password = PASSWORD, ip?: string) =>
  callAuth("/sign-in/email", { email, password }, { ip });

export const hasSession = async (cookie: string) =>
  (await auth().api.getSession({ headers: new Headers({ cookie }) })) !== null;

export async function join(email: string, role: "creator" | "admin" = "creator") {
  const { code } = await createInvitation(db(), { email, role });
  return claimInvitation({ code, name: "Dara", password: PASSWORD, language: "en" });
}

/** The code that an authenticator app shows now. */
export function phoneCode(totpURI: string, at = Date.now()): string {
  const secret = new URL(totpURI).searchParams.get("secret")!;
  const bits = [...secret.replace(/=+$/, "")]
    .map((c) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c).toString(2).padStart(5, "0"))
    .join("");
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30_000)));
  const hash = createHmac("sha1", key).update(counter).digest();
  return String((hash.readUInt32BE(hash[19] & 15) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

/** Turns two-factor on, as the setup page does. */
export async function turnOnTwoFactor(cookie: string) {
  const started = await callAuth("/two-factor/enable", { password: PASSWORD }, { cookie });
  const { totpURI, backupCodes } = started.data as { totpURI: string; backupCodes: string[] };
  const done = await callAuth("/two-factor/verify-totp", { code: phoneCode(totpURI) }, { cookie });
  return { totpURI, backupCodes, cookie: done.cookie, status: done.status };
}
