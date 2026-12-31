import { sql } from "drizzle-orm";
import { expect, it } from "vitest";
import { db } from "@/db";

// Rules for every table, also for the ones that somebody adds later.

const names = async (query: ReturnType<typeof sql>) =>
  (await db().execute<{ name: string }>(query)).rows.map((r) => r.name).sort();
const tables = sql`pg_class t join pg_namespace n on n.oid = t.relnamespace and n.nspname = 'public'`;

it("every table has a primary key", async () => {
  expect(
    await names(sql`select t.relname as name from ${tables} where t.relkind = 'r'
      and not exists (select 1 from pg_constraint c where c.conrelid = t.oid and c.contype = 'p')`),
  ).toEqual([]);
});

it("every relationship has an index", async () => {
  // Without it, PostgreSQL reads the whole table to open one creator's rows, or to delete them.
  expect(
    await names(sql`select t.relname || '.' || c.conname as name from ${tables}
      join pg_constraint c on c.conrelid = t.oid and c.contype = 'f'
      where not exists (select 1 from pg_index i where i.indrelid = t.oid and i.indpred is null
        and i.indkey[0] = c.conkey[1])`),
  ).toEqual([]);
});

it("every id of another table is a real relationship", async () => {
  const notOurs = [
    // IDs at a platform or in the storage
    "media_asset.upload_id",
    "publish_attempt.remote_id",
    "social_account.external_id",
    // Better Auth: names and numbers of its own, not rows of a table
    "account.account_id",
    "account.provider_id",
    "oauth_access_token.authorization_code_id",
    "oauth_access_token.reference_id",
    "oauth_client.client_discovery_id",
    "oauth_client.client_id",
    "oauth_client.reference_id",
    "oauth_client.software_id",
    "oauth_consent.reference_id",
    "oauth_refresh_token.authorization_code_id",
    "oauth_refresh_token.reference_id",
    "oauth_resource.signing_key_id",
  ];
  expect(
    await names(sql`select t.relname || '.' || a.attname as name from ${tables}
      join pg_attribute a on a.attrelid = t.oid and a.attnum > 0 and not a.attisdropped
      where t.relkind = 'r' and a.attname like '%\\_id'
      and not exists (select 1 from pg_constraint c where c.conrelid = t.oid and c.contype = 'f'
        and a.attnum = any (c.conkey))`),
  ).toEqual(notOurs.sort());
});

it("no table is about everything", async () => {
  // More columns than this: make a second table. The log in library decides the only exception.
  expect(
    await names(sql`select t.relname as name from ${tables}
      join pg_attribute a on a.attrelid = t.oid and a.attnum > 0 and not a.attisdropped
      where t.relkind = 'r' group by t.relname having count(*) > 18`),
  ).toEqual(["oauth_client"]);
});
