/**
 * The hardest test of posting, with real processes: 20 posts, two workers, one worker killed in the middle of
 * sending, and Redis emptied. At the end every post must be on the (fake) platform exactly once.
 * Takes about 3 minutes, because the real waiting times are used. Needs `pnpm db:up`. Run: pnpm test:worker
 *
 * It uses its own database (postone_test_worker) and its own Redis number (9).
 */
import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { Redis } from "ioredis";
import { Client } from "pg";

const NAME = "postone_test_worker";
const server = process.env.DATABASE_URL ?? "postgres://postone:postone-local-only@127.0.0.1:5440/postone";
const adminServer =
  process.env.ADMIN_DATABASE_URL ?? "postgres://postone_admin:postone-admin-local-only@127.0.0.1:5440/postone";
const withName = (name: string, url = server) => Object.assign(new URL(url), { pathname: `/${name}` }).toString();
const adminUrl = withName(NAME, adminServer);
const redisUrl = `${(process.env.REDIS_URL ?? "redis://127.0.0.1:6390").replace(/\/\d*$/, "")}/9`;
const folder = mkdtempSync(path.join(tmpdir(), "postone-worker-"));

Object.assign(process.env, {
  DATABASE_URL: withName(NAME),
  ADMIN_DATABASE_URL: adminUrl,
  REDIS_URL: redisUrl,
  APP_URL: "http://127.0.0.1:5000",
  AUTH_SECRET: "only-for-the-tests-only-for-the-tests",
  POSTONE_CONNECTOR: "fake",
  TIKTOK_CLIENT_KEY: "",
  GOOGLE_CLIENT_ID: "",
  FACEBOOK_APP_ID: "",
  RESEND_API_KEY: "",
  TELEGRAM_BOT_TOKEN: "",
  LOG_LEVEL: "warn",
  FAKE_STORE_DIR: path.join(folder, "fake"),
  EMAIL_OUTBOX_DIR: path.join(folder, "emails"),
  FAKE_SEND_MS: "4000",
  FAKE_SEND_LIMIT_MS: "9000",
  FAKE_PUBLISH_MS: "3000",
});

const workers: ChildProcess[] = [];
function startWorker(): ChildProcess {
  const args = ["--conditions=react-server", "--import", "tsx", "src/worker/index.ts"];
  const child = spawn(process.execPath, args, { stdio: ["ignore", "inherit", "inherit"] });
  workers.push(child);
  return child;
}
const say = (text: string) => console.log(`${Math.round(process.uptime())} s: ${text}`);

async function main(): Promise<boolean> {
  const admin = new Client({ connectionString: withName("postgres") });
  await admin.connect();
  await admin.query(`drop database if exists ${NAME} with (force)`);
  await admin.query(`create database ${NAME}`);
  await admin.end();
  const redis = new Redis(redisUrl);
  await redis.flushdb();

  const { migrateDatabase } = await import("../src/db/migrate");
  await migrateDatabase(withName(NAME), adminUrl, path.resolve("src/db/migrations"));
  const { db, schema, closeDatabase } = await import("../src/db");
  const { makePost } = await import("../src/test/posts");
  const { makeCreator, makeAccount } = await import("../src/test/data");
  const { fakePosts } = await import("../src/connectors/fake");

  const creator = await makeCreator();
  const accounts = [
    (await makeAccount(creator.workspace.id, "facebook")).id,
    (await makeAccount(creator.workspace.id, "telegram")).id,
  ];
  const words = ["", "#maybe", "", "#lost", "#busy"];
  for (let i = 0; i < 20; i++) {
    await makePost({
      creator,
      accountId: accounts[i % 2],
      platform: i % 2 ? "telegram" : "facebook",
      caption: `post ${i} ${words[i % words.length]}`,
      status: "SCHEDULED",
      runAt: new Date(Date.now() + (i < 14 ? 0 : 45_000)),
    });
  }

  const first = startWorker();
  startWorker();
  let sending = 0;
  while (sending < 4) {
    if (first.exitCode !== null || process.uptime() > 60) throw new Error("The worker doesn't send anything.");
    await sleep(50);
    sending = (await db().select().from(schema.publishAttempt)).filter((a) => a.state === "SENDING").length;
  }
  await sleep(1_500);
  first.kill("SIGKILL");
  say("one worker killed in the middle of sending");
  await sleep(500);
  const cut = (await db().select().from(schema.publishAttempt)).filter((a) => a.state === "SENDING").length;
  await redis.flushdb();
  say(`Redis emptied, ${cut} posts were being sent`);
  startWorker();
  redis.disconnect();

  let targets: (typeof schema.postTarget.$inferSelect)[] = [];
  while (process.uptime() < 420) {
    targets = await db().select().from(schema.postTarget);
    if (targets.every((t) => ["LIVE", "FAILED", "NEEDS_ACTION", "CANCELED"].includes(t.status))) break;
    await sleep(1_000);
  }

  const live = targets.filter((t) => t.status === "LIVE").length;
  const arrived = fakePosts();
  const doubles = arrived.length - new Set(arrived.map((p) => `${p.externalId} ${p.caption}`)).size;
  const again = arrived.filter((p) => p.calls > 1).length;
  say(`${live} of 20 live, ${arrived.length} arrived, ${doubles} double, ${again} sent again with the same ID`);
  await closeDatabase();
  return live === 20 && arrived.length === 20 && doubles === 0;
}

main()
  .catch((e: unknown) => {
    console.error(e);
    return false;
  })
  .then((ok) => {
    for (const w of workers) w.kill("SIGKILL");
    rmSync(folder, { recursive: true, force: true });
    console.log(ok ? "PASS" : "FAIL");
    process.exit(ok ? 0 : 1);
  });
