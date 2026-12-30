import "server-only";

import { and, eq, inArray, isNotNull, or } from "drizzle-orm";
import type { z } from "zod";
import { hasAccess } from "@/core/access/access";
import { UserError } from "@/core/user-error";
import { db, schema } from "@/db";
import { LOOK_FIRST } from "@/lib/reasons";
import { enqueuePublish } from "@/server/queue";
import { checkTime } from "./create";
import type { targetActionSchema } from "./schema";

type Workspace = typeof schema.workspace.$inferSelect;
const { mediaAsset, postMedia, postTarget } = schema;

/** What the creator can do with one account of a post. Each change works only from the right status. */
export async function changeTarget(
  workspace: Workspace,
  targetId: string,
  input: z.infer<typeof targetActionSchema>,
): Promise<void> {
  const now = new Date();
  const mine = and(eq(postTarget.id, targetId), eq(postTarget.workspaceId, workspace.id));
  const [target] = await db().select().from(postTarget).where(mine);
  if (!target) throw new UserError(404, "notFound");
  // The status the creator saw. If the worker changed it in the meantime, nothing happens.
  const unchanged = and(mine, eq(postTarget.status, target.status), eq(postTarget.updatedAt, target.updatedAt));
  const looksFirst = LOOK_FIRST.includes(target.reason ?? "");
  const allow = (ok: boolean) => {
    if (!ok) throw new UserError(409, "changedMeanwhile");
  };
  const fresh = { reason: null, errorCode: null, autoRetries: 0, alertedAt: null, emailedAt: null, updatedAt: now };

  let changed: { id: string }[];
  switch (input.action) {
    case "post-now":
      allow(["FAILED", "NEEDS_ACTION", "SCHEDULED"].includes(target.status));
      await mustBePostable(workspace, target.postId);
      changed = await db()
        .update(postTarget)
        .set({ ...fresh, status: "QUEUED", runAt: now })
        .where(unchanged)
        .returning({ id: postTarget.id });
      if (changed.length) await enqueuePublish(targetId);
      break;
    case "reschedule": {
      allow(target.status === "SCHEDULED" || (target.status === "NEEDS_ACTION" && !looksFirst));
      const at = checkTime(new Date(input.at), now);
      await mustBePostable(workspace, target.postId);
      changed = await db()
        .update(postTarget)
        .set({ ...fresh, status: "SCHEDULED", scheduledAt: at, runAt: at })
        .where(unchanged)
        .returning({ id: postTarget.id });
      break;
    }
    case "cancel":
      allow(["SCHEDULED", "QUEUED", "NEEDS_ACTION"].includes(target.status));
      changed = await db()
        .update(postTarget)
        .set({ ...fresh, status: "CANCELED", runAt: null })
        .where(unchanged)
        .returning({ id: postTarget.id });
      break;
    case "mark-posted":
      allow(target.status === "NEEDS_ACTION" && looksFirst);
      changed = await db()
        .update(postTarget)
        .set({ ...fresh, status: "LIVE", publishedAt: target.updatedAt })
        .where(unchanged)
        .returning({ id: postTarget.id });
      break;
  }
  allow(changed.length === 1);
}

async function mustBePostable(workspace: Workspace, postId: string) {
  if (!hasAccess(workspace)) throw new UserError(403, "noAccess");
  const gone = await db()
    .select({ id: mediaAsset.id })
    .from(postMedia)
    .innerJoin(mediaAsset, eq(mediaAsset.id, postMedia.mediaId))
    .where(and(eq(postMedia.postId, postId), or(eq(mediaAsset.uploaded, false), isNotNull(mediaAsset.deletedAt))))
    .limit(1);
  if (gone.length) throw new UserError(409, "mediaMissing");
}

/** Stops everything that hasn't been sent yet. */
export async function stopWaitingPosts(
  workspaceId: string,
  to: { status: "CANCELED" | "NEEDS_ACTION"; reason: "access_ended" | null },
  now = new Date(),
): Promise<number> {
  const stopped = await db()
    .update(postTarget)
    // The creator gets one email about the account, not one for each post.
    .set({ ...to, runAt: null, alertedAt: now, emailedAt: now, updatedAt: now })
    .where(and(eq(postTarget.workspaceId, workspaceId), inArray(postTarget.status, ["SCHEDULED", "QUEUED"])))
    .returning({ id: postTarget.id });
  return stopped.length;
}
