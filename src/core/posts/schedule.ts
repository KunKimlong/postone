import "server-only";

import { and, eq, exists, isNull, lte, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { after, DAY } from "@/lib/time";
import { enqueueCheck, enqueuePublish } from "@/server/queue";

const { postTarget, publishAttempt, workspace } = schema;

const EXPIRE_DAYS = 30;

/**
 * Every minute: posts that are due go to the queue. Everything that should be in the queue is added again, so
 * an emptied Redis or a stopped worker loses nothing.
 */
export async function queueDuePosts(now = new Date()): Promise<{ publish: string[]; check: string[] }> {
  const active = db()
    .select({ one: sql`1` })
    .from(workspace)
    .where(and(eq(workspace.id, postTarget.workspaceId), isNull(workspace.deletionRequestedAt)));
  await db()
    .update(postTarget)
    .set({ status: "QUEUED", updatedAt: now })
    .where(and(eq(postTarget.status, "SCHEDULED"), lte(postTarget.runAt, now), exists(active)));

  const waiting = await db()
    .select({ id: postTarget.id })
    .from(postTarget)
    .where(and(eq(postTarget.status, "QUEUED"), lte(postTarget.runAt, now)))
    .orderBy(postTarget.runAt)
    .limit(500);
  const checks = await db()
    .select({ id: publishAttempt.id })
    .from(publishAttempt)
    .where(lte(publishAttempt.nextCheckAt, now))
    .orderBy(publishAttempt.nextCheckAt)
    .limit(500);

  const result = { publish: waiting.map((t) => t.id), check: checks.map((a) => a.id) };
  await Promise.all(result.publish.map(enqueuePublish));
  await Promise.all(result.check.map((id) => enqueueCheck(id)));
  return result;
}

/** A post that waited 30 days for the creator is over. Otherwise its video would be kept forever. */
export async function expireOldPosts(now = new Date()) {
  await db()
    .update(postTarget)
    // The creator was already told when it stopped, so there is no second message.
    .set({ status: "FAILED", reason: "expired", alertedAt: now, emailedAt: now, updatedAt: now })
    .where(and(eq(postTarget.status, "NEEDS_ACTION"), lte(postTarget.updatedAt, after(now, -EXPIRE_DAYS * DAY))));
}
