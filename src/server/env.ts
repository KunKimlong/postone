import "server-only";

import { z } from "zod";

// Settings from the environment, checked once. A wrong setting stops the app with a clear message.
// Read lazily, so `next build` works without a database.

const optional = z.preprocess((v) => (v === "" ? undefined : v), z.string().optional());

const settings = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_URL: z.url({ protocol: /^https?$/ }).default("http://127.0.0.1:5000"),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  ADMIN_DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }), // can't read captions or files
  REDIS_URL: z.url({ protocol: /^rediss?$/ }),
  AUTH_SECRET: z.string().min(32),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug"]).default("info"),

  POSTONE_CONNECTOR: z.enum(["direct", "fake"]).default("direct"),
  FAKE_STORE_DIR: z.string().default(".data/fake"),
  // PostOne's own app at developers.tiktok.com.
  TIKTOK_CLIENT_KEY: optional,
  TIKTOK_CLIENT_SECRET: optional,
  // "yes" only after TikTok's audit. Before it, TikTok takes only "Only me" posts on private accounts.
  TIKTOK_APP_APPROVED: z.preprocess((v) => (v === "" ? undefined : v), z.enum(["yes", "no"]).default("no")),
  // PostOne's own project at console.cloud.google.com, for YouTube.
  GOOGLE_CLIENT_ID: optional,
  GOOGLE_CLIENT_SECRET: optional,
  // PostOne's own app at developers.facebook.com, for Facebook Pages.
  FACEBOOK_APP_ID: optional,
  FACEBOOK_APP_SECRET: optional,
  FACEBOOK_LOGIN_CONFIG_ID: optional, // only for an app with "Facebook Login for Business"

  // Cloudflare R2. STORAGE_ENDPOINT is for another S3 storage, such as the one in docker-compose.yml.
  STORAGE_ENDPOINT: optional,
  R2_ACCOUNT_ID: optional,
  R2_ACCESS_KEY_ID: optional,
  R2_SECRET_ACCESS_KEY: optional,
  R2_BUCKET: optional,

  // Cloudflare Turnstile, against robots on the log in screens. Both, or none: then it is off.
  TURNSTILE_SITE_KEY: optional,
  TURNSTILE_SECRET_KEY: optional,

  RESEND_API_KEY: optional,
  EMAIL_FROM: z.string().default("PostOne <hello@example.com>"),

  TELEGRAM_BOT_TOKEN: optional, // alerts to Long, not a creator's bot
  TELEGRAM_CHAT_ID: optional,
});

const schema = settings.superRefine((e, ctx) => {
  if (Boolean(e.TURNSTILE_SITE_KEY) === Boolean(e.TURNSTILE_SECRET_KEY)) return;
  const missing = e.TURNSTILE_SITE_KEY ? "TURNSTILE_SECRET_KEY" : "TURNSTILE_SITE_KEY";
  ctx.addIssue({ code: "custom", path: [missing], message: "Fill in both, or none." });
});

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;

export function env(): Env {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    // Names only, never values: a value may be a key.
    const names = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new Error(`These settings are missing or wrong: ${names}. See .env.example.`);
  }
  cached = parsed.data;
  return cached;
}
