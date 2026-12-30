import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll } from "vitest";
import { testUrls } from "./databases";

// Runs before each test file: its own database, Redis number and folder for the fake platform.
const urls = testUrls(Number(process.env.VITEST_POOL_ID ?? 1));
const folder = mkdtempSync(path.join(tmpdir(), "postone-test-"));
Object.assign(process.env, {
  DATABASE_URL: urls.database,
  ADMIN_DATABASE_URL: urls.admin,
  REDIS_URL: urls.redis,
  AUTH_SECRET: "only-for-the-tests-only-for-the-tests",
  APP_URL: "http://127.0.0.1:5000",
  LOG_LEVEL: "fatal",
  FAKE_STORE_DIR: path.join(folder, "fake"),
  EMAIL_OUTBOX_DIR: path.join(folder, "emails"),
  FAKE_PUBLISH_MS: "0",
});

afterAll(async () => {
  const { closeDatabase } = await import("@/db");
  await closeDatabase();
  rmSync(folder, { recursive: true, force: true });
});
