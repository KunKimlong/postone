import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { after, DAY } from "@/lib/time";

// Made-up creators and accounts for the tests. Never real customer data (Branch Rules, rule 7).

export async function emptyDatabase() {
  await db().execute(sql`truncate table "user", invitation, payment, admin_log, email_delivery,
    heartbeat, verification restart identity cascade`);
}

export async function makeCreator(
  options: {
    trialEndsAt?: Date | null;
    paidUntil?: Date | null;
    language?: "km" | "en";
    role?: "creator" | "admin";
  } = {},
) {
  const id = randomUUID();
  const email = `${id.slice(0, 8)}@example.com`;
  await db()
    .insert(schema.user)
    .values({ id, name: "Test Creator", email, language: options.language ?? "en", role: options.role ?? "creator" });
  const [workspace] = await db()
    .insert(schema.workspace)
    .values({
      ownerUserId: id,
      trialEndsAt: options.trialEndsAt === undefined ? after(new Date(), 14 * DAY) : options.trialEndsAt,
      paidUntil: options.paidUntil ?? null,
    })
    .returning();
  return { userId: id, email, workspace };
}

export async function makeAccount(
  workspaceId: string,
  platform: "facebook" | "tiktok" | "youtube" | "telegram",
  externalId: string = randomUUID(),
) {
  const [account] = await db()
    .insert(schema.socialAccount)
    .values({ workspaceId, platform, externalId, name: `Test ${platform}` })
    .returning();
  return account;
}
