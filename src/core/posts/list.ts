import "server-only";

import { and, count, desc, eq, gt, ilike, inArray, lt, or, sql } from "drizzle-orm";
import { UserError } from "@/core/user-error";
import { db, schema } from "@/db";
import type { PostsAnswer, PostView, SummaryAnswer, TargetStatus, TargetView } from "@/lib/api-types";
import type { Reason } from "@/lib/reasons";
import { after, DAY } from "@/lib/time";
import type { Platform, PostKind } from "@/platforms";
import { mediaInfo } from "./create";
import { isPrivateTikTok } from "./publish";

const { mediaAsset, post, postMedia, postTarget, socialAccount } = schema;
const PAGE = 20;
const iso = (d: Date | null) => d?.toISOString() ?? null;

async function views(rows: (typeof post.$inferSelect)[]): Promise<PostView[]> {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const [targets, files] = await Promise.all([
    db()
      .select({ target: postTarget, account: socialAccount })
      .from(postTarget)
      .innerJoin(socialAccount, eq(socialAccount.id, postTarget.socialAccountId))
      .where(inArray(postTarget.postId, ids))
      .orderBy(socialAccount.platform, socialAccount.name),
    db()
      .select({ postId: postMedia.postId, media: mediaAsset })
      .from(postMedia)
      .innerJoin(mediaAsset, eq(mediaAsset.id, postMedia.mediaId))
      .where(inArray(postMedia.postId, ids)),
  ]);
  return rows.map((p) => {
    const own = files.filter((f) => f.postId === p.id).map((f) => f.media);
    return {
      id: p.id,
      kind: p.kind.toLowerCase() as PostKind,
      caption: p.caption,
      createdAt: p.createdAt.toISOString(),
      mediaCount: own.length,
      video: mediaInfo(own).video,
      filesDeleted: own.some((m) => m.deletedAt !== null),
      targets: targets
        .filter((t) => t.target.postId === p.id)
        .map(({ target: t, account }): TargetView => ({
          id: t.id,
          accountId: account.id,
          platform: account.platform as Platform,
          accountName: account.name,
          title: account.platform === "youtube" ? (t.options as { title?: string }).title : undefined,
          status: t.status as TargetStatus,
          reason: t.reason as Reason | null,
          link: t.link,
          onlyMe: isPrivateTikTok(account.platform, t.options),
          scheduledAt: iso(t.scheduledAt),
          runAt: iso(t.runAt),
          publishedAt: iso(t.publishedAt),
        })),
    };
  });
}

/** Posts with these words in the text or in the YouTube title. */
function withWords(workspaceId: string, words: string) {
  const pattern = `%${words.replace(/[\\%_]/g, "\\$&")}%`;
  const titled = db()
    .select({ id: postTarget.postId })
    .from(postTarget)
    .where(and(eq(postTarget.workspaceId, workspaceId), sql`${postTarget.options}->>'title' ilike ${pattern}`));
  return or(ilike(post.caption, pattern), inArray(post.id, titled));
}

export async function listPosts(workspaceId: string, before: Date | null, words = ""): Promise<PostsAnswer> {
  const rows = await db()
    .select()
    .from(post)
    .where(
      and(
        eq(post.workspaceId, workspaceId),
        before ? lt(post.createdAt, before) : undefined,
        words ? withWords(workspaceId, words) : undefined,
      ),
    )
    .orderBy(desc(post.createdAt))
    .limit(PAGE + 1);
  const page = rows.slice(0, PAGE);
  return { posts: await views(page), nextBefore: rows.length > PAGE ? page[PAGE - 1].createdAt.toISOString() : null };
}

export async function getPost(workspaceId: string, postId: string): Promise<PostView> {
  const rows = await db()
    .select()
    .from(post)
    .where(and(eq(post.id, postId), eq(post.workspaceId, workspaceId)));
  const [view] = await views(rows);
  if (!view) throw new UserError(404, "notFound");
  return view;
}

export async function summary(workspaceId: string, now = new Date()): Promise<SummaryAnswer> {
  const week = after(now, -7 * DAY);
  const mine = eq(postTarget.workspaceId, workspaceId);
  const amount = async (...where: Parameters<typeof and>) =>
    (
      await db()
        .select({ n: count() })
        .from(postTarget)
        .where(and(mine, ...where))
    )[0].n;
  const [scheduled, postedThisWeek, needYou, failed] = await Promise.all([
    amount(eq(postTarget.status, "SCHEDULED")),
    amount(eq(postTarget.status, "LIVE"), gt(postTarget.publishedAt, week)),
    amount(eq(postTarget.status, "NEEDS_ACTION")),
    amount(eq(postTarget.status, "FAILED"), gt(postTarget.updatedAt, week)),
  ]);
  return { scheduled, postedThisWeek, needYou, failed };
}
