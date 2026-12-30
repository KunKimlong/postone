import path from "node:path";
import { Client } from "pg";
import { migrateDatabase } from "../db/migrate";
import { serverUrl, testUrls, WORKERS } from "./databases";

/** One empty database with every table, copied once for each test worker. */
export default async function setup() {
  const template = testUrls("template");
  const client = new Client({ connectionString: serverUrl });
  await client.connect();
  try {
    const names = [template.name, ...Array.from({ length: WORKERS }, (_, i) => testUrls(i + 1).name)];
    for (const name of names) await client.query(`drop database if exists ${name} with (force)`);
    await client.query(`create database ${template.name}`);
    await migrateDatabase(template.database, template.admin, path.resolve("src/db/migrations"));
    for (const name of names.slice(1)) await client.query(`create database ${name} template ${template.name}`);
  } finally {
    await client.end();
  }
}
