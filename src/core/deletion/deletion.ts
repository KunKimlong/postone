import "server-only";

import { and, eq, gt, inArray, isNotNull, isNull, or } from "drizzle-orm";
import { disconnectAll } from "@/core/accounts/accounts";
import { sendEmail } from "@/core/email";
import { removeFile } from "@/core/media/media";
import { stopWaitingPosts } from "@/core/posts/actions";
import { db, schema } from "@/db";
import { log } from "@/server/log";

const { emailDelivery, invitation, mediaAsset, postTarget, publishAttempt, session, user, workspace } = schema;

/** "Delete my account": from now on nobody can log in and nothing is sent. The worker does the rest. */
export async function requestDeletion(workspaceId: string, userId: string, now = new Date()): Promise<void> {
  await db()
    .update(workspace)
    .set({ deletionRequestedAt: now })
    .where(and(eq(workspace.id, workspaceId), isNull(workspace.deletionRequestedAt)));
  await stopWaitingPosts(workspaceId, { status: "CANCELED", reason: null }, now);
  await db().delete(session).where(eq(session.userId, userId));
}

/**
 * Finishes every requested deletion, in this order: connections, files, data. Each step can be
 * repeated, so after a problem the next run continues (Architecture, section 10). Payment records stay.
 */
export async function finishDeletions(now = new Date()): Promise<number> {
  const waiting = await db()
    .select({ workspace, user: { id: user.id, email: user.email, language: user.language } })
    .from(workspace)
    .innerJoin(user, eq(user.id, workspace.ownerUserId))
    .where(isNotNull(workspace.deletionRequestedAt));

  let finished = 0;
  for (const { workspace: w, user: owner } of waiting) {
    try {
      const sending = await db()
        .select({ id: publishAttempt.id })
        .from(publishAttempt)
        .innerJoin(postTarget, eq(postTarget.id, publishAttempt.targetId))
        .where(
          and(
            eq(postTarget.workspaceId, w.id),
            eq(publishAttempt.state, "SENDING"),
            gt(publishAttempt.nextCheckAt, now),
          ),
        );
      if (sending.length) continue; // a post is being sent this minute

      await disconnectAll(w.id);
      const files = await db()
        .select()
        .from(mediaAsset)
        .where(and(eq(mediaAsset.workspaceId, w.id), or(mediaAsset.uploaded, isNotNull(mediaAsset.uploadId))));
      for (const f of files) await removeFile(f);

      await sendEmail("account_deleted", owner.email, owner.language, {});
      await db().transaction(async (tx) => {
        await tx.delete(emailDelivery).where(eq(emailDelivery.toEmail, owner.email));
        await tx
          .delete(invitation)
          .where(or(eq(invitation.usedByUserId, owner.id), inArray(invitation.email, [owner.email])));
        await tx.delete(user).where(eq(user.id, owner.id)); // takes the workspace and everything in it along
      });
      log.info({ workspaceId: w.id }, "account deleted");
      finished++;
    } catch (e) {
      log.error({ workspaceId: w.id, error: e instanceof Error ? e.name : "" }, "deletion stopped, trying again later");
    }
  }
  return finished;
}
