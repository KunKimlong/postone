import "server-only";

import { and, eq, inArray, isNull } from "drizzle-orm";
import type { z } from "zod";
import { connector } from "@/connectors";
import { hasAccess } from "@/core/access/access";
import { UserError } from "@/core/user-error";
import { db, schema } from "@/db";
import { after, DAY, MINUTE } from "@/lib/time";
import { checkTarget, RULES, type MediaInfo, type PostingOptions, type Problem } from "@/platforms";
import { enqueuePublish } from "@/server/queue";
import type { newPostSchema } from "./schema";

type Workspace = typeof schema.workspace.$inferSelect;
const { mediaAsset, post, postMedia, postTarget, socialAccount } = schema;

export const MAX_DAYS_AHEAD = 60;

export function checkTime(at: Date, now = new Date()): Date {
  if (at < after(now, -2 * MINUTE)) throw new UserError(400, "timePast");
  if (at > after(now, MAX_DAYS_AHEAD * DAY)) throw new UserError(400, "timeTooFar", { days: MAX_DAYS_AHEAD });
  return at;
}

export function mediaInfo(files: (typeof mediaAsset.$inferSelect)[]): MediaInfo {
  const video = files.find((f) => f.kind === "VIDEO");
  return {
    count: files.length,
    largestBytes: Math.max(0, ...files.map((f) => f.sizeBytes)),
    video:
      video?.width && video.height && video.seconds
        ? { width: video.width, height: video.height, seconds: video.seconds }
        : undefined,
  };
}

/** Saves the post with one target for each account, or saves nothing. "Post now" is a post that is due now. */
export async function createPost(
  creator: { userId: string; workspace: Workspace },
  input: z.infer<typeof newPostSchema>,
): Promise<{ postId: string }> {
  const { workspace } = creator;
  if (!hasAccess(workspace)) throw new UserError(403, "noAccess");
  if (!connector.platforms().length) throw new UserError(503, "notConfigured");
  const now = new Date();
  const runAt = input.scheduledAt ? checkTime(new Date(input.scheduledAt), now) : now;

  const [existing] = await db().select().from(post).where(eq(post.id, input.id));
  if (existing) return alreadySaved(existing.workspaceId, workspace.id, existing.id);

  const accountIds = input.targets.map((t) => t.accountId);
  if (new Set(accountIds).size !== accountIds.length) throw new UserError(400, "accountTwice");
  const accounts = await db()
    .select()
    .from(socialAccount)
    .where(and(inArray(socialAccount.id, accountIds), eq(socialAccount.workspaceId, workspace.id)));

  const files = input.mediaIds.length
    ? await db()
        .select()
        .from(mediaAsset)
        .where(
          and(
            inArray(mediaAsset.id, input.mediaIds),
            eq(mediaAsset.workspaceId, workspace.id),
            isNull(mediaAsset.deletedAt),
          ),
        )
    : [];
  if (files.length !== input.mediaIds.length) throw new UserError(400, "mediaMissing");
  if (files.some((f) => !f.uploaded)) throw new UserError(409, "mediaNotReady");
  const fits =
    input.kind === "text"
      ? files.length === 0
      : input.kind === "video"
        ? files.length === 1 && files[0].kind === "VIDEO"
        : files.length > 0 && files.every((f) => f.kind === "PHOTO");
  if (!fits) throw new UserError(400, "mediaMissing");

  const media = mediaInfo(files);
  const found: Record<string, Problem[]> = {};
  for (const { accountId, target } of input.targets) {
    const account = accounts.find((a) => a.id === accountId);
    if (!account || account.platform !== target.platform || account.status !== "CONNECTED" || !account.inUse) {
      found[accountId] = [{ key: "accountNotConnected" }];
      continue;
    }
    const unsupported = RULES[target.platform].unsupported(input.kind);
    let options: PostingOptions = {};
    if (target.platform === "tiktok") {
      options = await connector.getOptions({ id: account.id, platform: "tiktok", externalId: account.externalId });
    }
    const list = unsupported
      ? [unsupported]
      : checkTarget(target, { kind: input.kind, caption: input.caption, media, account: options });
    if (list.length) found[accountId] = list;
  }
  if (Object.keys(found).length) throw new UserError(422, "rulesNotMet", undefined, { targets: found });

  const targetIds = await db().transaction(async (tx) => {
    const [saved] = await tx
      .insert(post)
      .values({
        id: input.id,
        workspaceId: workspace.id,
        kind: input.kind === "video" ? "VIDEO" : input.kind === "photo" ? "PHOTO" : "TEXT",
        caption: input.caption,
        createdByUserId: creator.userId,
      })
      .onConflictDoNothing()
      .returning({ id: post.id });
    if (!saved) return null; // the same form was sent twice at the same moment
    if (input.mediaIds.length) {
      // Locks the files, so a cleanup at this moment can't take them away.
      const locked = await tx
        .select({ id: mediaAsset.id })
        .from(mediaAsset)
        .where(and(inArray(mediaAsset.id, input.mediaIds), isNull(mediaAsset.deletedAt)))
        .for("share");
      if (locked.length !== input.mediaIds.length) throw new UserError(400, "mediaMissing");
      await tx
        .insert(postMedia)
        .values(input.mediaIds.map((mediaId, position) => ({ postId: input.id, mediaId, position })));
    }
    const rows = await tx
      .insert(postTarget)
      .values(
        input.targets.map(({ accountId, target }) => ({
          postId: input.id,
          workspaceId: workspace.id,
          socialAccountId: accountId,
          options: target.options,
          scheduledAt: input.scheduledAt ? runAt : null,
          runAt,
          status: input.scheduledAt ? ("SCHEDULED" as const) : ("QUEUED" as const),
          // Not the clock of the database: it is more exact than JavaScript, so it could never be compared.
          updatedAt: now,
        })),
      )
      .returning({ id: postTarget.id });
    return rows.map((r) => r.id);
  });
  if (targetIds && !input.scheduledAt) await Promise.all(targetIds.map(enqueuePublish));
  if (!targetIds) {
    const [other] = await db().select().from(post).where(eq(post.id, input.id));
    return alreadySaved(other.workspaceId, workspace.id, other.id);
  }
  return { postId: input.id };
}

function alreadySaved(owner: string, workspaceId: string, postId: string) {
  if (owner !== workspaceId) throw new UserError(400, "invalid");
  return { postId };
}
