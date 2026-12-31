import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createInvitation } from "@/core/access/invitations";
import { db, schema } from "@/db";
import { emptyDatabase } from "@/test/data";
import {
  callAuth,
  clearLimits,
  cookiesOf,
  hasSession,
  join,
  jsonRequest,
  newVisitor,
  PASSWORD,
  phoneCode,
  signIn,
  turnOnTwoFactor,
} from "@/test/login";
import { closeRateLimit } from "./rate-limit";

vi.mock("next/headers", () => ({ cookies: async () => ({ set: () => {} }), headers: async () => new Headers() }));

const EMAIL = "dara@example.com";

beforeEach(async () => {
  await emptyDatabase();
  await clearLimits();
});
afterAll(closeRateLimit);

function lastResetToken(): string {
  const folder = process.env.EMAIL_OUTBOX_DIR!;
  const file = readdirSync(folder)
    .filter((f) => f.includes("-reset-"))
    .sort()
    .at(-1)!;
  return /reset-password\?token=([\w-]+)/.exec(readFileSync(path.join(folder, file), "utf8"))![1];
}

describe("log in", () => {
  it("lets nobody sign up without an invitation", async () => {
    const res = await callAuth("/sign-up/email", { email: EMAIL, password: PASSWORD, name: "X", role: "admin" });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(await db().select().from(schema.user)).toHaveLength(0);
  });

  it("opens a session with the right password only", async () => {
    await join(EMAIL);
    const wrong = await signIn(EMAIL, "not the password");
    expect(wrong).toMatchObject({ status: 401, data: { code: "INVALID_EMAIL_OR_PASSWORD" } });
    const unknown = await signIn("nobody@example.com");
    expect(unknown.data).toEqual(wrong.data); // the same words, so nobody finds out who has an account
    const right = await signIn(EMAIL);
    expect(right).toMatchObject({ status: 200, data: { user: { language: "en" } } });
    expect(await hasSession(right.cookie)).toBe(true);
  });

  it("doesn't let a creator make themselves admin", async () => {
    const { userId } = await join(EMAIL);
    const { cookie } = await signIn(EMAIL);
    await callAuth("/update-user", { role: "admin" }, { cookie });
    const [user] = await db().select().from(schema.user).where(eq(schema.user.id, userId));
    expect(user.role).toBe("creator");
  });

  it("stops guessing for one email from many IP addresses", async () => {
    await join(EMAIL);
    for (let i = 0; i < 10; i++) expect((await signIn(EMAIL, `wrong password ${i}`)).status).toBe(401);
    expect((await signIn(EMAIL)).status).toBe(429);
    expect((await signIn("other@example.com")).status).toBe(401);
  });

  it("stops guessing from one IP address for many emails", async () => {
    const ip = newVisitor();
    const answers = [];
    for (let i = 0; i < 12; i++) answers.push((await signIn(`p${i}@example.com`, "wrong password", ip)).status);
    expect(answers.filter((s) => s === 429)).toHaveLength(2);
  });

  it("starts the count again after the right password", async () => {
    await join(EMAIL);
    for (let i = 0; i < 9; i++) await signIn(EMAIL, "wrong password");
    expect((await signIn(EMAIL)).status).toBe(200);
    for (let i = 0; i < 9; i++) expect((await signIn(EMAIL, "wrong password")).status).toBe(401);
  });
});

describe("reset the password", () => {
  it("works once, and logs out every device", async () => {
    await join(EMAIL);
    const { cookie } = await signIn(EMAIL);
    expect((await callAuth("/request-password-reset", { email: EMAIL })).status).toBe(200);
    await vi.waitFor(lastResetToken);
    const token = lastResetToken();
    // An app that may read the posts. Whoever knew the old password may have let it in.
    const [{ id: userId }] = await db().select().from(schema.user);
    await db().insert(schema.oauthClient).values({ id: "a", clientId: "app", redirectUris: [] });
    const now = new Date();
    await db()
      .insert(schema.oauthConsent)
      .values({ id: "a", clientId: "app", userId, scopes: ["posts:read"], createdAt: now, updatedAt: now });

    expect((await callAuth("/reset-password", { token, newPassword: "short" })).status).toBe(400);
    expect(await db().select().from(schema.oauthConsent)).toHaveLength(1);
    expect((await callAuth("/reset-password", { token, newPassword: "a new long password" })).status).toBe(200);
    expect(await hasSession(cookie)).toBe(false);
    expect(await db().select().from(schema.oauthConsent)).toEqual([]);
    expect((await signIn(EMAIL)).status).toBe(401);
    expect((await signIn(EMAIL, "a new long password")).status).toBe(200);

    const again = await callAuth("/reset-password", { token, newPassword: "another long password" });
    expect(again).toMatchObject({ status: 400, data: { code: "INVALID_TOKEN" } });
  });

  it("refuses a link older than one hour", async () => {
    await join(EMAIL);
    await callAuth("/request-password-reset", { email: EMAIL });
    const rows = await vi.waitFor(async () => {
      const found = await db().select().from(schema.verification);
      expect(found).toHaveLength(1);
      return found;
    });
    const minutes = (rows[0].expiresAt.getTime() - Date.now()) / 60_000;
    expect(minutes).toBeGreaterThan(58);
    expect(minutes).toBeLessThanOrEqual(60);
    const token = rows[0].identifier.replace("reset-password:", "");
    await db()
      .update(schema.verification)
      .set({ expiresAt: new Date(Date.now() - 1000) });
    expect((await callAuth("/reset-password", { token, newPassword: "a new long password" })).status).toBe(400);
  });

  it("gives the same answer for an unknown email, and sends nothing", async () => {
    await join(EMAIL);
    const known = await callAuth("/request-password-reset", { email: EMAIL });
    const unknown = await callAuth("/request-password-reset", { email: "nobody@example.com" });
    expect(unknown.data).toEqual(known.data);
    await vi.waitFor(async () => expect(await db().select().from(schema.emailDelivery)).toHaveLength(1));
    const sent = await db().select().from(schema.emailDelivery);
    expect(sent.map((e) => e.toEmail)).toEqual([EMAIL]);
  });
});

describe("the phone code", () => {
  it("is needed after the password, and a wrong one opens nothing", async () => {
    await join(EMAIL, "admin");
    const before = await signIn(EMAIL);
    const setup = await turnOnTwoFactor((await signIn(EMAIL)).cookie);
    expect(setup.status).toBe(200);
    expect(await hasSession(setup.cookie)).toBe(true);
    expect(await hasSession(before.cookie)).toBe(false); // it had only the password

    const password = await signIn(EMAIL);
    expect(password.data).toMatchObject({ twoFactorRedirect: true });
    expect(await hasSession(password.cookie)).toBe(false);

    const wrong = await callAuth("/two-factor/verify-totp", { code: "000000x" }, { cookie: password.cookie });
    expect(wrong.status).toBeGreaterThanOrEqual(400);
    const right = await callAuth(
      "/two-factor/verify-totp",
      { code: phoneCode(setup.totpURI) },
      { cookie: password.cookie },
    );
    expect(right.status).toBe(200);
    expect(await hasSession(right.cookie)).toBe(true);
  });

  it("can be a backup code, once", async () => {
    await join(EMAIL, "admin");
    const { backupCodes } = await turnOnTwoFactor((await signIn(EMAIL)).cookie);
    const use = async () => {
      const { cookie } = await signIn(EMAIL);
      return callAuth("/two-factor/verify-backup-code", { code: backupCodes[0] }, { cookie });
    };
    expect((await use()).status).toBe(200);
    expect((await use()).status).toBeGreaterThanOrEqual(400);
  });
});

describe("POST /api/join", () => {
  const send = async (body: unknown, headers?: Record<string, string>) => {
    const { POST } = await import("@/app/api/join/route");
    return POST(jsonRequest("/api/join", body, { "x-forwarded-for": newVisitor(), ...headers }));
  };

  it("makes the account and logs in", async () => {
    const { code } = await createInvitation(db(), { email: EMAIL });
    // Another email in the request changes nothing: the invitation decides.
    const res = await send({ code, name: " Dara ", password: PASSWORD, language: "km", email: "x@example.com" });
    expect(await res.json()).toEqual({ ok: true, signedIn: true });
    expect(await hasSession(cookiesOf(res))).toBe(true);
    const [user] = await db().select().from(schema.user);
    expect(user).toMatchObject({ email: EMAIL, name: "Dara", language: "km" });
  });

  it("explains what is wrong, and refuses other websites", async () => {
    const { code } = await createInvitation(db(), { email: EMAIL });
    const good = { code, name: "Dara", password: PASSWORD, language: "km" };
    expect(await (await send({ ...good, password: "short" })).json()).toMatchObject({
      error: { key: "passwordLength" },
    });
    expect(await (await send({ ...good, name: " " })).json()).toMatchObject({ error: { key: "nameMissing" } });
    expect((await send(good, { origin: "https://evil.example" })).status).toBe(403);
    expect(await db().select().from(schema.user)).toHaveLength(0);
  });
});
