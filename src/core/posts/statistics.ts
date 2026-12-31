import "server-only";

import { and, count, eq, gte, lt, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { TargetStatus } from "@/lib/api-types";
import { TIME_ZONE } from "@/lib/time";
import type { Platform } from "@/platforms";
import { postTime } from "./list";

// Counts of a creator's own posts, for finding habits and problems. PostOne doesn't know views or likes.
// One post to three accounts counts as three.

const { post, postTarget, socialAccount } = schema;
export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** The five words for a status that a creator understands. */
export const STATUS_WORDS = {
  posted: ["LIVE"],
  waiting: ["SCHEDULED", "QUEUED", "PUBLISHING"],
  needsCreator: ["NEEDS_ACTION"],
  failed: ["FAILED"],
  cancelled: ["CANCELED"],
} satisfies Record<string, TargetStatus[]>;
export type StatusWord = keyof typeof STATUS_WORDS;
export const WORDS = Object.keys(STATUS_WORDS) as [StatusWord, ...StatusWord[]];
export const statusWord = (status: TargetStatus): StatusWord =>
  WORDS.find((word) => (STATUS_WORDS[word] as TargetStatus[]).includes(status))!;

type Counts = Record<StatusWord, number>;
const nothing = (): Counts => ({ posted: 0, waiting: 0, needsCreator: 0, failed: 0, cancelled: 0 });

export async function statistics(workspaceId: string, from: Date, to: Date) {
  const local = sql`${postTime} at time zone ${sql.raw(`'${TIME_ZONE}'`)}`;
  const weekday = sql<number>`extract(isodow from ${local})::int`;
  const hour = sql<number>`extract(hour from ${local})::int`;
  // PostgreSQL counts, so a year of posts is still a small answer.
  const rows = await db()
    .select({
      platform: socialAccount.platform,
      accountId: socialAccount.id,
      account: socialAccount.name,
      kind: post.kind,
      status: postTarget.status,
      reason: postTarget.reason,
      weekday,
      hour,
      n: count(),
    })
    .from(postTarget)
    .innerJoin(socialAccount, eq(socialAccount.id, postTarget.socialAccountId))
    .innerJoin(post, eq(post.id, postTarget.postId))
    .where(and(eq(postTarget.workspaceId, workspaceId), gte(postTime, from), lt(postTime, to)))
    .groupBy(
      socialAccount.platform,
      socialAccount.id,
      socialAccount.name,
      post.kind,
      postTarget.status,
      postTarget.reason,
      sql`7`,
      sql`8`,
    );

  const total = nothing();
  const accounts = new Map<string, { platform: Platform; name: string } & Counts>();
  const postedByKind: Record<string, number> = {};
  const postedByWeekday: Record<string, number> = Object.fromEntries(WEEKDAYS.map((d) => [d, 0]));
  const postedByHour: Record<string, number> = {};
  const problems = new Map<string, { platform: Platform; reason: string; count: number }>();
  const add = (all: Record<string, number>, key: string, n: number) => (all[key] = (all[key] ?? 0) + n);

  for (const r of rows) {
    if (r.status === "DRAFT") continue;
    const column = statusWord(r.status);
    const platform = r.platform as Platform;
    const account = accounts.get(r.accountId) ?? { platform, name: r.account, ...nothing() };
    accounts.set(r.accountId, account);
    account[column] += r.n;
    total[column] += r.n;
    if (column === "posted") {
      add(postedByKind, r.kind.toLowerCase(), r.n);
      add(postedByWeekday, WEEKDAYS[r.weekday - 1], r.n);
      add(postedByHour, `${String(r.hour).padStart(2, "0")}:00`, r.n);
    }
    if ((column === "failed" || column === "needsCreator") && r.reason) {
      const key = `${platform} ${r.reason}`;
      const problem = problems.get(key) ?? { platform, reason: r.reason, count: 0 };
      problems.set(key, { ...problem, count: problem.count + r.n });
    }
  }
  return {
    total,
    accounts: [...accounts.values()].sort((a, b) => b.posted - a.posted),
    postedByKind,
    postedByWeekday,
    postedByHour: Object.fromEntries(Object.entries(postedByHour).sort(([a], [b]) => a.localeCompare(b))),
    problems: [...problems.values()].sort((a, b) => b.count - a.count),
  };
}
