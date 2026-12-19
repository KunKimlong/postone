import "server-only";

import { Queue, Worker } from "bullmq";
import { and, count, eq, lte } from "drizzle-orm";
import { db, pool, schema } from "@/db";
import { env } from "@/server/env";
import { log } from "@/server/log";
import { redisConnection } from "@/server/redis";

// The worker runs all the time, next to the web app, from the same code (Architecture, section 2).
// B1: it starts, checks PostgreSQL and Redis, and runs the scheduler tick every minute.
// Moving due posts to the queue and sending them comes in task B8.

const SCHEDULER_QUEUE = "scheduler";

async function checkConnections() {
  await pool().query("select 1");
  const r = redisConnection();
  try {
    await r.ping();
  } finally {
    r.disconnect();
  }
}

async function tick() {
  const [row] = await db()
    .select({ due: count() })
    .from(schema.postTarget)
    .where(and(eq(schema.postTarget.status, "SCHEDULED"), lte(schema.postTarget.runAt, new Date())));
  log.debug({ due: row?.due ?? 0 }, "scheduler tick");
}

async function main() {
  env(); // stops here with a clear message if a setting is wrong
  await checkConnections();

  const queue = new Queue(SCHEDULER_QUEUE, { connection: redisConnection() });
  await queue.upsertJobScheduler("every-minute", { every: 60_000 }, { name: "tick" });

  const worker = new Worker(
    SCHEDULER_QUEUE,
    async (job) => {
      if (job.name === "tick") await tick();
    },
    { connection: redisConnection(), concurrency: 1 },
  );
  worker.on("failed", (job, err) => log.error({ job: job?.name, err: err.message }, "job failed"));

  log.info("worker ready");

  // Finish the current job before stopping (Architecture, section 11).
  let stopping = false;
  const stop = async (signal: string) => {
    if (stopping) return;
    stopping = true;
    log.info({ signal }, "worker stopping");
    await worker.close();
    await queue.close();
    await pool().end();
    process.exit(0);
  };
  process.on("SIGTERM", () => void stop("SIGTERM"));
  process.on("SIGINT", () => void stop("SIGINT"));
}

main().catch((err: unknown) => {
  log.fatal({ err: err instanceof Error ? err.message : String(err) }, "worker could not start");
  process.exit(1);
});
