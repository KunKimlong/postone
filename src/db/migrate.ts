import path from "node:path";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client } from "pg";
import { ADMIN_GRANTS, ADMIN_ROLE } from "./admin-grants";

// Applies the database changes, then sets up the admin page's own login. Safe to run again.
// Your computer: pnpm db:migrate. Server: node dist/migrate.mjs, before every restart.

const list = (columns: string[]) => columns.map((c) => `"${c}"`).join(", ");

export async function migrateDatabase(databaseUrl: string, adminDatabaseUrl: string, folder: string) {
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    await migrate(drizzle(client), { migrationsFolder: folder });

    const admin = new URL(adminDatabaseUrl);
    if (decodeURIComponent(admin.username) !== ADMIN_ROLE) {
      throw new Error(`ADMIN_DATABASE_URL must use the login "${ADMIN_ROLE}".`);
    }
    const password = client.escapeLiteral(decodeURIComponent(admin.password));
    const { rowCount } = await client.query("select 1 from pg_roles where rolname = $1", [ADMIN_ROLE]);
    await client.query("begin");
    await client.query(`${rowCount ? "alter" : "create"} role ${ADMIN_ROLE} login password ${password}`);
    // Take everything away first, so removing a line in admin-grants.ts really removes the right.
    await client.query(`revoke all on all tables in schema public from ${ADMIN_ROLE}`);
    const columns = await client.query(
      "select table_name, column_name from information_schema.columns where table_schema = 'public'",
    );
    for (const { table_name, column_name } of columns.rows) {
      await client.query(`revoke all ("${column_name}") on "${table_name}" from ${ADMIN_ROLE}`);
    }
    await client.query(`grant usage on schema public to ${ADMIN_ROLE}`);
    for (const g of ADMIN_GRANTS) {
      if (g.select) await client.query(`grant select (${list(g.select)}) on "${g.table}" to ${ADMIN_ROLE}`);
      if (g.insert) await client.query(`grant insert (${list(g.insert)}) on "${g.table}" to ${ADMIN_ROLE}`);
      if (g.update) await client.query(`grant update (${list(g.update)}) on "${g.table}" to ${ADMIN_ROLE}`);
    }
    await client.query("commit");
  } finally {
    await client.end();
  }
}

if (process.argv[1] && /migrate\.(ts|mjs)$/.test(process.argv[1])) {
  const { DATABASE_URL, ADMIN_DATABASE_URL, MIGRATIONS_DIR } = process.env;
  if (!DATABASE_URL || !ADMIN_DATABASE_URL) {
    console.error("Set DATABASE_URL and ADMIN_DATABASE_URL first. See .env.example.");
    process.exit(1);
  }
  migrateDatabase(DATABASE_URL, ADMIN_DATABASE_URL, MIGRATIONS_DIR ?? path.resolve("src/db/migrations")).then(
    () => console.log("Database is up to date."),
    (e: unknown) => {
      console.error(e instanceof Error ? e.message : e);
      process.exit(1);
    },
  );
}
