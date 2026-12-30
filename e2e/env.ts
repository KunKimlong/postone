import path from "node:path";

// The browser test has its own database, Redis number, port and fake platform. It never uses a real key.
const url = (name: string, fallback: string, change: (u: URL) => void) => {
  const u = new URL(process.env[name] ?? fallback);
  change(u);
  return u.toString();
};
export const DATABASE = "postone_test_browser";
export const PORT = 5001;
export const FOLDER = path.resolve(".data/browser-test");
export const FAKE_POSTS = path.join(FOLDER, "fake", "posts");

const local = "127.0.0.1:5440/postone";
export const testEnv = {
  NODE_ENV: "production" as const,
  APP_URL: `http://127.0.0.1:${PORT}`,
  DATABASE_URL: url("DATABASE_URL", `postgres://postone:postone-local-only@${local}`, (u) => {
    u.pathname = `/${DATABASE}`;
  }),
  ADMIN_DATABASE_URL: url("ADMIN_DATABASE_URL", `postgres://postone_admin:postone-admin-local-only@${local}`, (u) => {
    u.pathname = `/${DATABASE}`;
  }),
  REDIS_URL: url("REDIS_URL", "redis://127.0.0.1:6390", (u) => {
    u.pathname = "/3";
  }),
  AUTH_SECRET: "only-for-the-tests-only-for-the-tests",
  LOG_LEVEL: "warn",
  POSTONE_CONNECTOR: "fake",
  FAKE_STORE_DIR: path.join(FOLDER, "fake"),
  FAKE_PUBLISH_MS: "1000",
  EMAIL_OUTBOX_DIR: path.join(FOLDER, "emails"),
  TIKTOK_CLIENT_KEY: "",
  GOOGLE_CLIENT_ID: "",
  FACEBOOK_APP_ID: "",
  TIKTOK_CLIENT_SECRET: "",
  TURNSTILE_SITE_KEY: "",
  TURNSTILE_SECRET_KEY: "",
  RESEND_API_KEY: "",
  TELEGRAM_BOT_TOKEN: "",
  TELEGRAM_CHAT_ID: "",
  STORAGE_ENDPOINT: "http://127.0.0.1:8390",
  R2_ACCOUNT_ID: "",
  R2_ACCESS_KEY_ID: "postone-local",
  R2_SECRET_ACCESS_KEY: "postone-local-only",
  R2_BUCKET: "postone",
  NEXT_TELEMETRY_DISABLED: "1",
};
