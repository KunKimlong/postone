import "server-only";

import { and, asc, eq, inArray, isNull, lte, or } from "drizzle-orm";
import { emailsSentLastDay, sendEmail } from "@/core/email";
import { db, schema } from "@/db";
import type { Reason } from "@/lib/reasons";
import { after, HOUR, TIME_ZONE } from "@/lib/time";
import { PLATFORM_NAMES, type Platform } from "@/platforms";
import { env } from "@/server/env";
import { tellLong } from "./telegram";

const { postTarget, socialAccount, user, workspace } = schema;

/** Failure emails stop here, so that a password email is never blocked by the daily limit (Email, rule 2). */
const FAILURE_EMAILS_STOP_AT = 80;
const BATCH = 200;

const clock = new Intl.DateTimeFormat("en-GB", { timeZone: TIME_ZONE, dateStyle: "short", timeStyle: "short" });

// The columns are named one by one: no caption, title, link or file can slip in.
const columns = {
  id: postTarget.id,
  workspaceId: postTarget.workspaceId,
  platform: socialAccount.platform,
  status: postTarget.status,
  reason: postTarget.reason,
  code: postTarget.errorCode,
  at: postTarget.updatedAt,
  creator: user.name,
  email: user.email,
  language: user.language,
};
const stopped = () =>
  db()
    .select(columns)
    .from(postTarget)
    .innerJoin(socialAccount, eq(socialAccount.id, postTarget.socialAccountId))
    .innerJoin(workspace, eq(workspace.id, postTarget.workspaceId))
    .innerJoin(user, eq(user.id, workspace.ownerUserId))
    .$dynamic();
const needsMessage = inArray(postTarget.status, ["FAILED", "NEEDS_ACTION"]);

/** Every minute: one Telegram message to Long about everything that stopped since the last one. */
export async function alertLong(now = new Date()): Promise<number> {
  const rows = await stopped()
    .where(and(needsMessage, isNull(postTarget.alertedAt)))
    .orderBy(asc(postTarget.updatedAt))
    .limit(BATCH);
  if (!rows.length) return 0;

  const lines = rows.slice(0, 20).map((r) => {
    const word = r.status === "FAILED" ? "Failed" : "Needs the creator";
    const code = r.code ? ` (${r.code})` : "";
    return `• ${r.creator}, ${PLATFORM_NAMES[r.platform as Platform]}, ${clock.format(r.at)}: ${word}, ${r.reason}${code}`;
  });
  const ours = rows.some((r) => r.reason === "our_problem");
  const text = [
    ours ? "‼️ PostOne: our problem, please look now" : "PostOne: posts that stopped",
    ...lines,
    ...(rows.length > 20 ? [`…and ${rows.length - 20} more`] : []),
    new URL("/admin/posts", env().APP_URL).toString(),
  ].join("\n");

  const { TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID } = env();
  // Without a Telegram bot there is nobody to tell. The admin page still shows everything.
  if (TELEGRAM_BOT_TOKEN && TELEGRAM_CHAT_ID && !(await tellLong(text))) return 0; // again in a minute
  await db()
    .update(postTarget)
    .set({ alertedAt: now })
    .where(
      inArray(
        postTarget.id,
        rows.map((r) => r.id),
      ),
    );
  return rows.length;
}

/** One email for many failures: the first at once, the others together an hour later (Email, rule 1). */
export async function emailCreators(now = new Date()): Promise<number> {
  const rows = await stopped()
    .where(
      and(
        needsMessage,
        isNull(postTarget.emailedAt),
        isNull(workspace.deletionRequestedAt),
        // Creators who had an email this hour wait, without holding back the others.
        or(isNull(workspace.lastFailureEmailAt), lte(workspace.lastFailureEmailAt, after(now, -HOUR))),
      ),
    )
    .orderBy(asc(postTarget.updatedAt))
    .limit(BATCH);
  let sent = 0;
  for (const [workspaceId, list] of Map.groupBy(rows, (r) => r.workspaceId)) {
    const { email, language } = list[0];
    if ((await emailsSentLastDay()) >= FAILURE_EMAILS_STOP_AT) break;
    // Marked first: a second email about the same post is worse than none, because the app shows it anyway.
    await db().update(workspace).set({ lastFailureEmailAt: now }).where(eq(workspace.id, workspaceId));
    await db()
      .update(postTarget)
      .set({ emailedAt: now })
      .where(
        inArray(
          postTarget.id,
          list.map((r) => r.id),
        ),
      );
    await sendEmail("failures", email, language, {
      items: list.map((r) => ({ platform: r.platform as Platform, at: r.at, reason: r.reason as Reason })),
      link: new URL("/app/posts", env().APP_URL).toString(),
    });
    sent++;
  }
  return sent;
}
