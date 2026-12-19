import { defineConfig } from "drizzle-kit";

// Database changes: `pnpm db:generate` writes a migration from src/db/schema.ts,
// `pnpm db:migrate` applies it. Every change must still work with the old app (Branch Rules, section 7).
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./src/db/migrations",
  dbCredentials: { url: process.env.DATABASE_URL ?? "postgres://postone:postone-local-only@127.0.0.1:5440/postone" },
  strict: true,
  verbose: false,
});
