import "server-only";

import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { env } from "@/server/env";
import * as schema from "./schema";

// One pool per process (web or worker). Kept on globalThis so dev reloads don't open new pools.
const store = globalThis as unknown as { __postonePool?: Pool };

export function pool(): Pool {
  store.__postonePool ??= new Pool({ connectionString: env().DATABASE_URL, max: 10 });
  return store.__postonePool;
}

export function db() {
  return drizzle(pool(), { schema });
}

export { schema };
