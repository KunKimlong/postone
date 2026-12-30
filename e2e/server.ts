/** Starts the built app and the worker with an empty test database. Playwright runs and stops this. */
import { spawn } from "node:child_process";
import { rmSync } from "node:fs";
import path from "node:path";
import { Redis } from "ioredis";
import { Client } from "pg";
import { migrateDatabase } from "../src/db/migrate";
import { DATABASE, FOLDER, PORT, testEnv } from "./env";

async function main() {
  const server = new URL(testEnv.DATABASE_URL);
  server.pathname = "/postgres";
  const admin = new Client({ connectionString: server.toString() });
  await admin.connect();
  await admin.query(`drop database if exists ${DATABASE} with (force)`);
  await admin.query(`create database ${DATABASE}`);
  await admin.end();
  await migrateDatabase(testEnv.DATABASE_URL, testEnv.ADMIN_DATABASE_URL, path.resolve("src/db/migrations"));
  const redis = new Redis(testEnv.REDIS_URL);
  await redis.flushdb(); // only this Redis number
  redis.disconnect();
  rmSync(FOLDER, { recursive: true, force: true });

  const env = { ...process.env, ...testEnv } as NodeJS.ProcessEnv;
  const start = (...args: string[]) => spawn(process.execPath, args, { env, stdio: "inherit" });
  const children = [
    start("node_modules/next/dist/bin/next", "start", "-p", String(PORT), "-H", "127.0.0.1"),
    start("--conditions=react-server", "--import", "tsx", "src/worker/index.ts"),
  ];
  const stop = () => {
    children.forEach((c) => c.kill());
    process.exit();
  };
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
}

void main();
