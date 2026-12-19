import "server-only";

import { Redis } from "ioredis";
import { env } from "@/server/env";
import { log } from "@/server/log";

/** A new Redis connection. BullMQ workers need maxRetriesPerRequest: null. */
export function redisConnection(): Redis {
  const r = new Redis(env().REDIS_URL, { maxRetriesPerRequest: null });
  // Without a listener, a lost connection crashes the process instead of reconnecting.
  r.on("error", (err) => log.warn({ err: err.message }, "redis connection problem"));
  return r;
}
