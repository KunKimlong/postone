import "server-only";

import { eq } from "drizzle-orm";
import { db, pool, schema } from "@/db";
import { redisConnection } from "@/server/redis";

const WORKER_SILENT_MS = 5 * 60_000;

const withTimeout = <T>(p: Promise<T>, ms: number) =>
  Promise.race([p, new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), ms).unref())]);

export type Health = { ok: boolean; database: boolean; redis: boolean; worker: boolean };

/** The worker writes this every minute. */
export async function beat(now = new Date()) {
  await db()
    .insert(schema.heartbeat)
    .values({ name: "worker", at: now })
    .onConflictDoUpdate({ target: schema.heartbeat.name, set: { at: now } });
}

export async function checkHealth(): Promise<Health> {
  const works = (check: () => Promise<boolean>) => withTimeout(check(), 3_000).catch(() => false);
  const [database, redis, worker] = await Promise.all([
    works(async () => Boolean(await pool().query("select 1"))),
    works(async () => {
      const r = redisConnection();
      try {
        return (await withTimeout(r.ping(), 2_500)) === "PONG";
      } finally {
        r.disconnect();
      }
    }),
    works(async () => {
      const [row] = await db().select().from(schema.heartbeat).where(eq(schema.heartbeat.name, "worker"));
      return Boolean(row) && Date.now() - row.at.getTime() < WORKER_SILENT_MS;
    }),
  ]);
  return { ok: database && redis && worker, database, redis, worker };
}
