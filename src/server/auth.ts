import "server-only";

import { createHash } from "node:crypto";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { twoFactor } from "better-auth/plugins";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { sendEmail } from "@/core/email";
import { env } from "@/server/env";
import { isHuman } from "@/server/human-check";
import { visitorAddress } from "@/server/limits";
import { log } from "@/server/log";
import { consume, forget } from "@/server/rate-limit";

// Log in, reset password and the admin's phone code, with Better Auth (Technology, section 3).
// Nobody can sign up here. A user is made only in core/access/invitations.ts, with an invitation.

export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 128;

/** Per email address, whatever IP the guesses come from. A correct password starts the count again. */
const PER_EMAIL: Record<string, { window: number; max: number }> = {
  "/sign-in/email": { window: 15 * 60, max: 10 },
  "/request-password-reset": { window: 60 * 60, max: 5 },
};

// Only a hash, so Redis never holds an address.
const emailKey = (path: string, email: unknown) =>
  `limit:${path}:${createHash("sha256").update(String(email).trim().toLowerCase()).digest("base64url")}`;

function create() {
  const { APP_URL, AUTH_SECRET } = env();
  return betterAuth({
    appName: "PostOne",
    baseURL: APP_URL,
    secret: AUTH_SECRET,
    telemetry: { enabled: false },
    database: drizzleAdapter(db(), { provider: "pg", schema }),
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      minPasswordLength: PASSWORD_MIN,
      maxPasswordLength: PASSWORD_MAX,
      resetPasswordTokenExpiresIn: 3600,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, token }) => {
        const language = (user as { language?: string }).language === "en" ? "en" : "km";
        const link = new URL("/reset-password", APP_URL);
        link.searchParams.set("token", token);
        await sendEmail("reset", user.email, language, { link: link.toString() });
      },
    },
    user: {
      // input: false means nobody can change these through the log in API.
      additionalFields: {
        role: { type: "string", required: false, defaultValue: "creator", input: false },
        language: { type: "string", required: false, defaultValue: "km", input: false },
      },
    },
    databaseHooks: {
      user: {
        update: {
          // This path changes the user only when two-factor is turned on. Older sessions had only the password,
          // so all of them end. The phone that turned it on gets a new one right after this.
          after: async (user, ctx) => {
            if (ctx?.path !== "/two-factor/verify-totp") return;
            await db().delete(schema.session).where(eq(schema.session.userId, user.id));
          },
        },
      },
    },
    plugins: [twoFactor({ issuer: "PostOne" })],
    rateLimit: {
      enabled: true,
      window: 60,
      max: 100,
      customRules: {
        "/sign-in/email": { window: 60, max: 10 },
        "/request-password-reset": { window: 60, max: 5 },
        "/reset-password": { window: 60, max: 10 },
        "/change-password": { window: 60, max: 10 },
        "/verify-password": { window: 60, max: 10 },
        "/two-factor/*": { window: 60, max: 10 },
      },
      customStorage: { consume: (key, rule) => consume(`limit:ip:${key}`, rule) },
    },
    advanced: {
      ipAddress: { ipAddressHeaders: ["x-forwarded-for"] }, // Caddy sets it and removes what a visitor sent
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        const rule = PER_EMAIL[ctx.path];
        if (!rule || !ctx.body?.email) return;
        // Before the count per email, so a robot can't use up the tries of somebody else. Without a request it is
        // our own call from /api/join, after an invitation.
        if (ctx.request && !(await isHuman(ctx.request.headers, visitorAddress(ctx.request.headers)))) {
          throw new APIError("FORBIDDEN", { code: "HUMAN_CHECK", message: "The human check failed." });
        }
        const { allowed } = await consume(emailKey(ctx.path, ctx.body.email), rule);
        if (!allowed)
          throw new APIError("TOO_MANY_REQUESTS", { code: "TOO_MANY_REQUESTS", message: "Try again later." });
      }),
      after: createAuthMiddleware(async (ctx) => {
        if (ctx.path === "/sign-in/email" && !(ctx.context.returned instanceof Error)) {
          await forget(emailKey(ctx.path, ctx.body?.email));
        }
      }),
    },
    logger: {
      // Only the message: the extra values can hold an email address.
      log: (level, message) => log[level === "debug" ? "debug" : level]({ part: "log in" }, message),
    },
  });
}

const store = globalThis as unknown as { __postoneAuth?: ReturnType<typeof create> };

/** Made at the first use, so `next build` works without settings. */
export function auth() {
  store.__postoneAuth ??= create();
  return store.__postoneAuth;
}
