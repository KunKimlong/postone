import "server-only";

import { Queue, Worker, type Job } from "bullmq";
import { checkAttempt, publishTarget } from "@/core/posts/publish";
import { closeDatabase, pool } from "@/db";
import { env } from "@/server/env";
import { log } from "@/server/log";
import { closeQueues, QUEUES } from "@/server/queue";
import { redisConnection } from "@/server/redis";
import { everyHour, everyMinute, messages } from "./jobs";

// The worker runs all the time, next to the web app, from the same code (Architecture, section 2).
// PostgreSQL remembers everything. Redis only says "now", so it can be emptied at any moment.

const MINUTE = 60_000;

async function checkConnections() {
  await pool().query("select 1");
  const r = redisConnection();
  try {
    await r.ping();
  } finally {
    r.disconnect();
  }
}

async function main() {
  env(); // stops here with a clear message if a setting is wrong
  await checkConnections();

  const start = (name: string, concurrency: number, run: (job: Job) => Promise<unknown>) => {
    const worker = new Worker(name, run, { connection: redisConnection(), concurrency });
    // Only the kind of error: the text of a database error can hold a caption.
    worker.on("failed", (job, e) => log.error({ queue: name, id: job?.data?.id, error: e.name }, "job failed"));
    worker.on("error", (e) => log.warn({ queue: name, err: e.message }, "worker connection problem"));
    return worker;
  };

  const running = new Set<string>();
  /** Slow runs don't pile up: the next minute simply tries again. */
  const once = async (name: string, run: () => Promise<void>) => {
    if (running.has(name)) return;
    running.add(name);
    try {
      await run();
    } finally {
      running.delete(name);
    }
  };

  const workers = [
    start(QUEUES.publish, 5, (job) => publishTarget(job.data.id)),
    start(QUEUES.check, 10, (job) => checkAttempt(job.data.id)),
  ];

  // A plain timer, not a job in Redis: an emptied Redis would take the job that repairs it along.
  const system = [
    setInterval(() => void once("minute", everyMinute), MINUTE),
    setInterval(() => void once("messages", messages), MINUTE),
    setInterval(() => void once("hour", everyHour), 60 * MINUTE),
  ];
  void once("minute", everyMinute);
  void once("messages", messages);
  void once("hour", everyHour);

  // The first version of the worker kept its schedule in Redis. Remove what is left of it.
  const old = new Queue("scheduler", { connection: redisConnection() });
  void old
    .obliterate({ force: true })
    .catch(() => {})
    .finally(() => old.close());

  log.info("worker ready");

  // Finish the current sends before stopping (Architecture, section 11).
  let stopping = false;
  const stop = async (signal: string) => {
    if (stopping) return;
    stopping = true;
    log.info({ signal }, "worker stopping");
    system.forEach(clearInterval);
    await Promise.all(workers.map((w) => w.close()));
    await closeQueues();
    await closeDatabase();
    process.exit(0);
  };
  process.on("SIGTERM", () => void stop("SIGTERM"));
  process.on("SIGINT", () => void stop("SIGINT"));
}

main().catch((err: unknown) => {
  log.fatal({ err: err instanceof Error ? err.message : String(err) }, "worker could not start");
  process.exit(1);
});
