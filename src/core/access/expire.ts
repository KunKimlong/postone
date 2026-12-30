import "server-only";

import { and, eq, isNotNull, isNull, lt, ne } from "drizzle-orm";
import { disconnectAll } from "@/core/accounts/accounts";
import { sendEmail } from "@/core/email";
import { stopWaitingPosts } from "@/core/posts/actions";
import { db, schema } from "@/db";
import { after, DAY } from "@/lib/time";
import { log } from "@/server/log";
import { ACCESS_GRACE_DAYS, accessEndsAt, hasAccess } from "./access";

const { socialAccount, user, workspace } = schema;
const REMIND_DAYS = 3;

/**
 * When a trial or a paid month ends: remind first, then stop the scheduled posts and tell the creator, and some
 * days later take back every connection, which frees the place (Architecture, section 10).
 */
export async function endAccess(now = new Date()): Promise<void> {
  const rows = await db()
    .select({ workspace, email: user.email, language: user.language })
    .from(workspace)
    .innerJoin(user, eq(user.id, workspace.ownerUserId))
    .where(and(isNotNull(workspace.trialEndsAt), isNull(workspace.deletionRequestedAt)));

  for (const { workspace: w, email, language } of rows) {
    const end = accessEndsAt(w);
    if (!end) continue;
    if (hasAccess(w, now)) {
      if (w.accessEndedAt) await db().update(workspace).set({ accessEndedAt: null }).where(eq(workspace.id, w.id));
      const remindFrom = after(end, -REMIND_DAYS * DAY);
      if (now >= remindFrom && (!w.trialReminderAt || w.trialReminderAt < remindFrom)) {
        await db().update(workspace).set({ trialReminderAt: now }).where(eq(workspace.id, w.id));
        await sendEmail("trial_ending", email, language, { endsAt: end });
      }
      continue;
    }
    if (!w.accessEndedAt) {
      await db()
        .update(workspace)
        .set({ accessEndedAt: now })
        .where(and(eq(workspace.id, w.id), isNull(workspace.accessEndedAt)));
      const posts = await stopWaitingPosts(w.id, { status: "NEEDS_ACTION", reason: "access_ended" }, now);
      log.info({ workspaceId: w.id, posts }, "access ended");
      await sendEmail("access_ended", email, language, {});
    }
  }

  const over = await db()
    .selectDistinct({ workspace })
    .from(workspace)
    .innerJoin(socialAccount, eq(socialAccount.workspaceId, workspace.id))
    .where(
      and(
        ne(socialAccount.status, "DISCONNECTED"),
        isNull(workspace.deletionRequestedAt),
        lt(workspace.accessEndedAt, after(now, -ACCESS_GRACE_DAYS * DAY)),
      ),
    );
  for (const { workspace: w } of over) {
    if (hasAccess(w, now)) continue; // paid just now
    try {
      await disconnectAll(w.id);
    } catch {
      log.warn({ workspaceId: w.id }, "accounts not disconnected, trying again later");
      continue;
    }
    log.info({ workspaceId: w.id }, "place is free again");
  }
}
