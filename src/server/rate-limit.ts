import "server-only";

import { Redis } from "ioredis";
import { env } from "@/server/env";
import { log } from "@/server/log";

// Counts requests in Redis. If Redis doesn't answer, PostOne still works: this process counts alone for a while.

export type Rule = { window: number; max: number }; // window in seconds
type Answer = { allowed: boolean; retryAfter: number | null };

const store = globalThis as unknown as { __postoneLimitRedis?: Redis };

function redis(): Redis {
  if (!store.__postoneLimitRedis) {
    // Unlike the queue's connection, a request must not wait here while Redis is down.
    const r = new Redis(env().REDIS_URL, { maxRetriesPerRequest: 1, commandTimeout: 1_000, connectTimeout: 1_000 });
    r.on("error", () => {});
    store.__postoneLimitRedis = r;
  }
  return store.__postoneLimitRedis;
}

// One step, so many requests at the same time can't all pass.
const SCRIPT = `
local n = redis.call('INCR', KEYS[1])
if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
return { n, redis.call('TTL', KEYS[1]) }`;

const memory = new Map<string, { count: number; until: number }>();
/** So not every request waits for a Redis that is down. */
const REST_MS = 10_000;
let redisRestsUntil = 0;

function consumeInMemory(key: string, { window, max }: Rule): Answer {
  const now = Date.now();
  for (const [k, v] of memory) if (v.until <= now) memory.delete(k);
  const entry = memory.get(key) ?? { count: 0, until: now + window * 1000 };
  entry.count += 1;
  memory.set(key, entry);
  return entry.count <= max
    ? { allowed: true, retryAfter: null }
    : { allowed: false, retryAfter: Math.ceil((entry.until - now) / 1000) };
}

export async function consume(key: string, rule: Rule): Promise<Answer> {
  if (Date.now() < redisRestsUntil) return consumeInMemory(key, rule);
  try {
    const [count, ttl] = (await redis().eval(SCRIPT, 1, key, rule.window)) as [number, number];
    return count <= rule.max ? { allowed: true, retryAfter: null } : { allowed: false, retryAfter: Math.max(ttl, 1) };
  } catch {
    redisRestsUntil = Date.now() + REST_MS;
    log.warn("redis doesn't answer, requests are counted in memory");
    return consumeInMemory(key, rule);
  }
}

export async function forget(key: string): Promise<void> {
  memory.delete(key);
  await redis()
    .del(key)
    .catch(() => {});
}

export async function closeRateLimit() {
  store.__postoneLimitRedis?.disconnect();
  store.__postoneLimitRedis = undefined;
}
