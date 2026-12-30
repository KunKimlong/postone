import "server-only";

import { Queue } from "bullmq";
import { Redis } from "ioredis";
import { env } from "@/server/env";
import { log } from "@/server/log";

// PostgreSQL remembers, Redis runs. A job that is lost here is added again by the scheduler within a minute,
// so a problem with Redis never stops a request and never loses a post.

export const QUEUES = { publish: "publish", check: "check" } as const;

const store = globalThis as unknown as { __postoneQueues?: Map<string, { queue: Queue; connection: Redis }> };

function queue(name: string): Queue {
  const queues = (store.__postoneQueues ??= new Map());
  const old = queues.get(name);
  if (old) return old.queue;
  // Fail at once instead of waiting for Redis: the scheduler is the backup.
  const connection = new Redis(env().REDIS_URL, { maxRetriesPerRequest: 1, connectTimeout: 2_000 });
  connection.on("error", (e) => log.warn({ err: e.message }, "redis connection problem"));
  const q = new Queue(name, {
    connection,
    // Finished jobs must go, or the same ID is ignored the next time. Retries are ours, not BullMQ's.
    defaultJobOptions: { removeOnComplete: true, removeOnFail: true, attempts: 1 },
  });
  q.on("error", () => {});
  queues.set(name, { queue: q, connection });
  return q;
}

async function add(name: string, jobId: string, delay = 0): Promise<void> {
  try {
    await Promise.race([
      queue(name).add(name, { id: jobId.slice(0, 36) }, { jobId, delay }),
      new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 3_000).unref()),
    ]);
  } catch (e) {
    log.warn({ queue: name, err: e instanceof Error ? e.message : "" }, "job not added, the scheduler will do it");
  }
}

/** The target ID is the job ID, so the same post waits only once. */
export const enqueuePublish = (targetId: string) => add(QUEUES.publish, targetId);

/** Each check has its own ID: one with the ID of a check that is running now would be ignored. */
export const enqueueCheck = (attemptId: string, delayMs = 0) =>
  add(QUEUES.check, `${attemptId}-${delayMs ? Date.now() + delayMs : "now"}`, delayMs);

export async function closeQueues() {
  const queues = [...(store.__postoneQueues?.values() ?? [])];
  store.__postoneQueues = undefined;
  await Promise.all(
    queues.map(async ({ queue: q, connection }) => {
      await q.close().catch(() => {});
      connection.disconnect();
    }),
  );
}
