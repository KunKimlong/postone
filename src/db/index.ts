import "server-only";

import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { env } from "@/server/env";
import * as schema from "./schema";

// One pool per process (web or worker). Kept on globalThis so dev reloads don't open new pools.
const store = globalThis as unknown as { __postonePool?: Pool; __postoneAdminPool?: Pool };

export function pool(): Pool {
  store.__postonePool ??= new Pool({ connectionString: env().DATABASE_URL, max: 10 });
  return store.__postonePool;
}

export function db() {
  return drizzle(pool(), { schema });
}

/** The admin page's own login. PostgreSQL refuses it captions, titles, links and files (admin-grants.ts). */
export function adminDb() {
  store.__postoneAdminPool ??= new Pool({ connectionString: env().ADMIN_DATABASE_URL, max: 3 });
  return drizzle(store.__postoneAdminPool, { schema });
}

export async function closeDatabase() {
  await Promise.all([store.__postonePool?.end(), store.__postoneAdminPool?.end()]);
  store.__postonePool = store.__postoneAdminPool = undefined;
}

export type Db = ReturnType<typeof db>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export { schema };
