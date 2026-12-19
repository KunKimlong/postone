import "server-only";

import { pool } from "@/db";
import { redisConnection } from "@/server/redis";

const withTimeout = <T>(p: Promise<T>, ms: number) =>
  Promise.race([p, new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), ms))]);

export async function checkHealth(): Promise<{ ok: boolean; database: boolean; redis: boolean }> {
  const database = await withTimeout(pool().query("select 1"), 3_000)
    .then(() => true)
    .catch(() => false);

  let redis = false;
  try {
    const r = redisConnection();
    try {
      redis = (await withTimeout(r.ping(), 3_000)) === "PONG";
    } finally {
      r.disconnect();
    }
  } catch {
    redis = false;
  }
  return { ok: database && redis, database, redis };
}
