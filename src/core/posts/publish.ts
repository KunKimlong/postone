import "server-only";

import { randomUUID } from "node:crypto";
import { and, asc, count, eq, gt, inArray, lte, or, sql } from "drizzle-orm";
import {
  connector,
  ConnectorError,
  type AccountRef,
  type Failure,
  type PublishAnswer,
  type PublishResult,
} from "@/connectors";
import { hasAccess } from "@/core/access/access";
import { db, schema, type Tx } from "@/db";
import type { Reason } from "@/lib/reasons";
import { after, DAY, HOUR, MINUTE } from "@/lib/time";
import { checkTarget, RULES, type Platform, type PostingOptions, type PostKind, type Target } from "@/platforms";
import { log } from "@/server/log";
import { enqueueCheck } from "@/server/queue";
import { downloadLink } from "@/server/storage";
import { mediaInfo } from "./create";

// How a post is sent once and only once (Architecture, section 6).
//
//   QUEUED --claim--> PUBLISHING + a new attempt (SENDING) --send--> ACCEPTED or UNKNOWN --check--> result
//
// The attempt is saved before anything is sent. From then on, only two things may happen to it:
// ask what became of it, or send the same attempt again after it is certain that it can never be posted.

const { mediaAsset, post, postMedia, postTarget, publishAttempt, socialAccount, workspace } = schema;

const LATE_MS = HOUR;
const RETRY_AFTER_MS = [MINUTE, 5 * MINUTE, 30 * MINUTE];
const CHECK_AFTER_MS = [0.5, 1, 2, 5, 15, 30, 70].map((m) => m * MINUTE);
/** After this, stop asking the platform and ask the creator to look. */
export const GIVE_UP_MS = 20 * HOUR;
const LINK_WAIT_MS = DAY;
const OPEN = ["SENDING", "ACCEPTED", "UNKNOWN"] as const;

/** 30 s, 1, 2, 5, 15, 30 and 70 minutes after sending, then every hour. */
export function nextCheck(sentAt: Date, now: Date): Date {
  const passed = now.getTime() - sentAt.getTime();
  const step = CHECK_AFTER_MS.find((ms) => ms > passed + 1_000);
  return step === undefined ? after(now, HOUR) : after(sentAt, step);
}

async function load(targetId: string) {
  const [row] = await db()
    .select({ target: postTarget, post, account: socialAccount, workspace })
    .from(postTarget)
    .innerJoin(post, eq(post.id, postTarget.postId))
    .innerJoin(socialAccount, eq(socialAccount.id, postTarget.socialAccountId))
    .innerJoin(workspace, eq(workspace.id, postTarget.workspaceId))
    .where(eq(postTarget.id, targetId));
  if (!row) return null;
  const files = await db()
    .select({ media: mediaAsset })
    .from(postMedia)
    .innerJoin(mediaAsset, eq(mediaAsset.id, postMedia.mediaId))
    .where(eq(postMedia.postId, row.post.id))
    .orderBy(asc(postMedia.position));
  return { ...row, files: files.map((f) => f.media), platform: row.account.platform as Platform };
}
type Loaded = NonNullable<Awaited<ReturnType<typeof load>>>;

const kindOf = (l: Loaded) => l.post.kind.toLowerCase() as PostKind;
const accountOf = (l: Loaded): AccountRef => ({
  id: l.account.id,
  platform: l.platform,
  externalId: l.account.externalId,
});
/** TikTok gives a link only for a post that others can see. */
export const isPrivateTikTok = (platform: string, options: unknown) =>
  platform === "tiktok" && (options as { privacy?: string }).privacy === "SELF_ONLY";
const targetOf = (l: Loaded) => ({ platform: l.platform, options: l.target.options }) as Target;

type Stop = { status: "NEEDS_ACTION" | "FAILED" | "CANCELED"; reason: Reason | null; code?: string };

/** Moves a target that nobody else has moved in the meantime. */
async function stopTarget(tx: Tx | ReturnType<typeof db>, id: string, from: "QUEUED" | "PUBLISHING", stop: Stop) {
  await tx
    .update(postTarget)
    .set({ status: stop.status, reason: stop.reason, errorCode: stop.code ?? null, updatedAt: new Date() })
    .where(and(eq(postTarget.id, id), eq(postTarget.status, from)));
}

/** Reads what the account allows now, and says why the post can't be sent, or null when it can. */
async function reasonToStop(l: Loaded, now: Date): Promise<Stop | { retry: Failure } | null> {
  if (l.workspace.deletionRequestedAt) return { status: "CANCELED", reason: null };
  if (!hasAccess(l.workspace, now)) return { status: "NEEDS_ACTION", reason: "access_ended" };
  if (l.target.runAt && now.getTime() - l.target.runAt.getTime() > LATE_MS) {
    return { status: "NEEDS_ACTION", reason: "too_late" };
  }
  if (l.account.status === "DISCONNECTED" || !l.account.inUse) {
    return { status: "NEEDS_ACTION", reason: "not_connected" };
  }
  if (l.account.status === "NEEDS_RECONNECT") return { status: "NEEDS_ACTION", reason: "reconnect" };
  if (l.files.some((f) => f.deletedAt || !f.uploaded)) return { status: "FAILED", reason: "file_deleted" };

  // TikTok's choices can change between planning and posting.
  let options: PostingOptions = {};
  if (l.platform === "tiktok") {
    try {
      options = await connector.getOptions(accountOf(l));
    } catch (e) {
      const failure = failureOf(e);
      if (failure.reason === "reconnect") await needsReconnect(db(), l.account.id);
      return failure.group === "temporary" ? { retry: failure } : outcomeOf(failure);
    }
  }
  const problems = checkTarget(targetOf(l), {
    kind: kindOf(l),
    caption: l.post.caption,
    media: mediaInfo(l.files),
    account: options,
  });
  return problems.length ? { status: "NEEDS_ACTION", reason: "choices", code: problems[0].key } : null;
}

/** Other posts to this account wait until it is connected again. */
async function needsReconnect(tx: Tx | ReturnType<typeof db>, accountId: string) {
  await tx
    .update(socialAccount)
    .set({ status: "NEEDS_RECONNECT" })
    .where(and(eq(socialAccount.id, accountId), eq(socialAccount.status, "CONNECTED")));
}

const failureOf = (e: unknown): Failure =>
  e instanceof ConnectorError ? e.failure : { group: "unknown", reason: "unknown" };

/** What the creator sees after a failure that we don't retry ourselves (Architecture, section 7). */
function outcomeOf(f: Failure): Stop {
  const asks = f.group === "limit" || f.group === "connection" || f.group === "maybe_posted";
  return { status: asks ? "NEEDS_ACTION" : "FAILED", reason: f.reason, code: f.code };
}

/** Sends one queued target. Safe to call any number of times, also at the same moment. */
export async function publishTarget(targetId: string, now = new Date()): Promise<void> {
  const l = await load(targetId);
  if (!l || l.target.status !== "QUEUED" || (l.target.runAt && l.target.runAt > now)) return;

  const stop = await reasonToStop(l, now);
  if (stop && "retry" in stop) return retryLater(db(), l.target, "QUEUED", stop.retry, now);
  if (stop) return stopTarget(db(), targetId, "QUEUED", stop);

  const attempt = await claim(l, now);
  if (!attempt) return;
  await send(l, attempt.id, attempt.sentAt!);
}

/** In one step: QUEUED → PUBLISHING and a new attempt. Returns null if another worker was first. */
async function claim(l: Loaded, now: Date) {
  return db().transaction(async (tx) => {
    // One at a time for each account, so two posts can't both take the last place of the day.
    await tx.select().from(socialAccount).where(eq(socialAccount.id, l.account.id)).for("update");
    const limit = RULES[l.platform].dailyLimit;
    if (limit !== null) {
      const [{ used }] = await tx
        .select({ used: count() })
        .from(postTarget)
        .where(
          and(
            eq(postTarget.socialAccountId, l.account.id),
            or(eq(postTarget.status, "PUBLISHING"), gt(postTarget.publishedAt, after(now, -DAY))),
          ),
        );
      if (used >= limit) {
        await stopTarget(tx, l.target.id, "QUEUED", { status: "NEEDS_ACTION", reason: "daily_limit" });
        return null;
      }
    }
    const [claimed] = await tx
      .update(postTarget)
      .set({ status: "PUBLISHING", reason: null, errorCode: null, updatedAt: now })
      .where(and(eq(postTarget.id, l.target.id), eq(postTarget.status, "QUEUED"), lte(postTarget.runAt, now)))
      .returning({ id: postTarget.id });
    if (!claimed) return null;
    const [{ last }] = await tx
      .select({ last: sql<number>`coalesce(max(${publishAttempt.number}), 0)::int` })
      .from(publishAttempt)
      .where(eq(publishAttempt.targetId, l.target.id));
    const [attempt] = await tx
      .insert(publishAttempt)
      .values({
        id: randomUUID(),
        targetId: l.target.id,
        number: last + 1,
        state: "SENDING",
        sentAt: now,
        // If this worker stops now, the attempt is checked after this time, not sent again.
        nextCheckAt: after(now, connector.sendLimitMs + MINUTE),
      })
      .returning();
    return attempt;
  });
}

async function send(l: Loaded, attemptId: string, startedAt: Date): Promise<void> {
  // Only the worker that started this try may go on. One that was asleep for a long time has lost it.
  const mine = and(
    eq(publishAttempt.id, attemptId),
    eq(publishAttempt.state, "SENDING"),
    eq(publishAttempt.sentAt, startedAt),
  );
  let lost = false;
  let answer: PublishAnswer;
  try {
    answer = await connector.publish({
      attemptId,
      account: accountOf(l),
      kind: kindOf(l),
      caption: l.post.caption,
      files: l.files.map((f) => ({ link: () => downloadLink(f.r2Key), mimeType: f.mimeType, sizeBytes: f.sizeBytes })),
      video: mediaInfo(l.files).video,
      target: targetOf(l),
      starts: async (remoteId) => {
        const saved = await db()
          .update(publishAttempt)
          .set({ remoteId })
          .where(mine)
          .returning({ id: publishAttempt.id });
        if (saved.length) return;
        lost = true;
        throw new Error("Another worker has this attempt.");
      },
    });
  } catch (e) {
    if (lost) return;
    // Never treat a surprise as "not posted".
    log.error({ attemptId, error: e instanceof Error ? e.name : "" }, "sending stopped without an answer");
    answer = { kind: "unknown" };
  }
  log.info({ attemptId, targetId: l.target.id, platform: l.platform, answer: answer.kind }, "sent");

  if (answer.kind === "failed") return fail(attemptId, answer, new Date());
  const now = new Date();
  const nextCheckAt = nextCheck(now, now);
  await db()
    .update(publishAttempt)
    .set({ state: answer.kind === "accepted" ? "ACCEPTED" : "UNKNOWN", sentAt: now, nextCheckAt })
    .where(mine);
  await enqueueCheck(attemptId, nextCheckAt.getTime() - now.getTime());
}

type TargetRow = Pick<typeof postTarget.$inferSelect, "id" | "autoRetries">;

/** 1, 5, then 30 minutes later. After that it has failed. */
async function retryLater(
  tx: Tx | ReturnType<typeof db>,
  target: TargetRow,
  from: "QUEUED" | "PUBLISHING",
  failure: Failure,
  now: Date,
) {
  const wait = RETRY_AFTER_MS[target.autoRetries];
  if (wait === undefined) {
    return stopTarget(tx, target.id, from, { status: "FAILED", reason: failure.reason, code: failure.code });
  }
  await tx
    .update(postTarget)
    .set({
      status: "QUEUED",
      runAt: after(now, wait),
      autoRetries: target.autoRetries + 1,
      errorCode: failure.code ?? null,
      updatedAt: now,
    })
    .where(and(eq(postTarget.id, target.id), eq(postTarget.status, from)));
}

/** Closes an open attempt. Returns its target, or null if someone else closed it first. */
async function closeAttempt(tx: Tx, attemptId: string, state: "SUCCEEDED" | "FAILED", now: Date, code?: string) {
  const [closed] = await tx
    .update(publishAttempt)
    .set({ state, errorCode: code ?? null, finishedAt: now, checkedAt: now, nextCheckAt: null })
    .where(and(eq(publishAttempt.id, attemptId), inArray(publishAttempt.state, [...OPEN])))
    .returning({ targetId: publishAttempt.targetId });
  if (!closed) return null;
  const [target] = await tx.select().from(postTarget).where(eq(postTarget.id, closed.targetId)).for("update");
  return target;
}

async function fail(attemptId: string, failure: Failure, now: Date): Promise<void> {
  await db().transaction(async (tx) => {
    const target = await closeAttempt(tx, attemptId, "FAILED", now, failure.code);
    if (!target) return;
    log.warn({ attemptId, targetId: target.id, group: failure.group, code: failure.code }, "attempt failed");
    if (failure.group === "temporary") return retryLater(tx, target, "PUBLISHING", failure, now);
    if (failure.reason === "reconnect") {
      await needsReconnect(tx, target.socialAccountId);
    }
    await stopTarget(tx, target.id, "PUBLISHING", outcomeOf(failure));
  });
}

const sentAttempt = (a: typeof publishAttempt.$inferSelect, l: Loaded) => ({
  attemptId: a.id,
  account: accountOf(l),
  remoteId: a.remoteId,
  sentAt: a.sentAt ?? a.createdAt,
  sizeBytes: l.files.reduce((sum, f) => sum + f.sizeBytes, 0),
});

/** Asks what became of one attempt. */
export async function checkAttempt(attemptId: string, now = new Date()): Promise<void> {
  const [attempt] = await db().select().from(publishAttempt).where(eq(publishAttempt.id, attemptId));
  if (!attempt) return;
  if (attempt.state === "SUCCEEDED") return findLink(attempt, now);
  if (attempt.state === "FAILED") return;
  // Still sending: the answer will come from send(), or this is checked again when the time is over.
  if (attempt.state === "SENDING" && attempt.nextCheckAt && attempt.nextCheckAt > now) return;

  const l = await load(attempt.targetId);
  if (!l) return;

  let result: PublishResult;
  try {
    result = await connector.getResult(sentAttempt(attempt, l), now);
  } catch (e) {
    log.error({ attemptId, code: failureOf(e).code }, "status could not be read");
    result = { state: "publishing", unsure: true };
  }

  switch (result.state) {
    case "live": {
      const { url } = result;
      await db().transaction(async (tx) => {
        const target = await closeAttempt(tx, attemptId, "SUCCEEDED", now);
        if (!target) return;
        await tx
          .update(postTarget)
          .set({ status: "LIVE", link: url ?? null, publishedAt: now, reason: null, errorCode: null, updatedAt: now })
          .where(and(eq(postTarget.id, target.id), eq(postTarget.status, "PUBLISHING")));
        // TikTok can take hours to give the link.
        if (!url && !isPrivateTikTok(l.platform, l.target.options)) {
          await tx
            .update(publishAttempt)
            .set({ nextCheckAt: after(now, HOUR) })
            .where(eq(publishAttempt.id, attemptId));
        }
      });
      return;
    }
    case "in_tiktok_app":
      await db().transaction(async (tx) => {
        const target = await closeAttempt(tx, attemptId, "SUCCEEDED", now, "fallback_to_inbox");
        if (target) await stopTarget(tx, target.id, "PUBLISHING", { status: "NEEDS_ACTION", reason: "in_tiktok_app" });
      });
      return;
    case "failed":
      return fail(attemptId, result, now);
    case "not_found":
    case "publishing": {
      if (now.getTime() - attempt.createdAt.getTime() > GIVE_UP_MS) {
        return fail(attemptId, { group: "maybe_posted", reason: "no_clear_answer", code: "no_clear_answer" }, now);
      }
      // Certainly not posted, and it can't come later: the same attempt again.
      if (result.state === "not_found" && attempt.state !== "ACCEPTED") {
        if (!hasAccess(l.workspace, now) || l.workspace.deletionRequestedAt) {
          return fail(attemptId, { group: "limit", reason: "access_ended" }, now);
        }
        const [again] = await db()
          .update(publishAttempt)
          .set({
            state: "SENDING",
            remoteId: null,
            sentAt: now,
            nextCheckAt: after(now, connector.sendLimitMs + MINUTE),
          })
          .where(
            and(
              eq(publishAttempt.id, attemptId),
              eq(publishAttempt.state, attempt.state),
              // Another check at this moment changed the time, so only one of the two sends.
              eq(publishAttempt.sentAt, attempt.sentAt!),
            ),
          )
          .returning({ id: publishAttempt.id });
        if (again) await send(l, attemptId, now);
        return;
      }
      const nextCheckAt = nextCheck(attempt.sentAt ?? attempt.createdAt, now);
      // ACCEPTED is never sent again, so it needs a platform that is sure.
      const arrived = result.state === "publishing" && !result.unsure;
      const state = attempt.state === "SENDING" ? "UNKNOWN" : arrived ? "ACCEPTED" : attempt.state;
      await db()
        .update(publishAttempt)
        .set({ state, checkedAt: now, nextCheckAt })
        .where(and(eq(publishAttempt.id, attemptId), eq(publishAttempt.state, attempt.state)));
      await enqueueCheck(attemptId, nextCheckAt.getTime() - now.getTime());
    }
  }
}

/** Posted, but the link comes later: ask every hour for 24 hours. */
async function findLink(attempt: typeof publishAttempt.$inferSelect, now: Date) {
  if (!attempt.nextCheckAt) return;
  const l = await load(attempt.targetId);
  if (!l || l.target.link || l.target.status !== "LIVE") {
    await db().update(publishAttempt).set({ nextCheckAt: null }).where(eq(publishAttempt.id, attempt.id));
    return;
  }
  const result = await connector.getResult(sentAttempt(attempt, l), now).catch(() => null);
  const url = result?.state === "live" ? result.url : undefined;
  if (url) await db().update(postTarget).set({ link: url }).where(eq(postTarget.id, l.target.id));
  const waited = now.getTime() - (attempt.finishedAt ?? now).getTime();
  await db()
    .update(publishAttempt)
    .set({ checkedAt: now, nextCheckAt: url || waited > LINK_WAIT_MS ? null : after(now, HOUR) })
    .where(eq(publishAttempt.id, attempt.id));
}
