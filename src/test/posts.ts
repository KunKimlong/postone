import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { after, MINUTE } from "@/lib/time";
import { makeAccount, makeCreator } from "./data";

type Platform = "facebook" | "tiktok" | "youtube" | "telegram";

export const OPTIONS = {
  facebook: {},
  telegram: {},
  tiktok: {
    privacy: "SELF_ONLY",
    allowComments: false,
    allowDuet: false,
    allowStitch: false,
    promotes: false,
    paidPromotion: false,
    ownBrand: false,
  },
  youtube: { title: "A title", privacy: "public", paidPromotion: false, madeForKids: false },
} as const;

type Creator = Omit<Awaited<ReturnType<typeof makeCreator>>, "userId"> & { userId: string };

/** A saved post with one target. Text for Facebook and Telegram, a video for TikTok and YouTube. */
export async function makePost(
  options: {
    creator?: Creator;
    accountId?: string;
    platform?: Platform;
    caption?: string;
    status?: "SCHEDULED" | "QUEUED" | "NEEDS_ACTION" | "FAILED" | "LIVE" | "PUBLISHING";
    runAt?: Date;
    updatedAt?: Date;
    withVideo?: boolean;
  } = {},
) {
  const platform = options.platform ?? "facebook";
  const creator = options.creator ?? (await makeCreator());
  const accountId = options.accountId ?? (await makeAccount(creator.workspace.id, platform)).id;
  const withVideo = options.withVideo ?? (platform === "tiktok" || platform === "youtube");
  const postId = randomUUID();
  await db()
    .insert(schema.post)
    .values({
      id: postId,
      workspaceId: creator.workspace.id,
      kind: withVideo ? "VIDEO" : "TEXT",
      caption: options.caption ?? "hello",
      createdByUserId: creator.userId,
    });
  let mediaId: string | undefined;
  if (withVideo) {
    [{ id: mediaId }] = await db()
      .insert(schema.mediaAsset)
      .values({
        workspaceId: creator.workspace.id,
        r2Key: `media/${randomUUID()}`,
        kind: "VIDEO",
        mimeType: "video/mp4",
        sizeBytes: 1000,
        width: 1080,
        height: 1920,
        seconds: 30,
        uploaded: true,
      })
      .returning({ id: schema.mediaAsset.id });
    await db().insert(schema.postMedia).values({ postId, mediaId, position: 0 });
  }
  const now = new Date();
  const runAt = options.runAt ?? after(now, -MINUTE);
  const [{ id: targetId }] = await db()
    .insert(schema.postTarget)
    .values({
      postId,
      workspaceId: creator.workspace.id,
      socialAccountId: accountId,
      options: OPTIONS[platform],
      status: options.status ?? "QUEUED",
      scheduledAt: runAt,
      runAt,
      updatedAt: options.updatedAt ?? now,
    })
    .returning({ id: schema.postTarget.id });
  return { creator, accountId, postId, targetId, mediaId };
}

export async function readTarget(id: string) {
  const [target] = await db().select().from(schema.postTarget).where(eq(schema.postTarget.id, id));
  return target;
}
export const attemptsOf = (targetId: string) =>
  db()
    .select()
    .from(schema.publishAttempt)
    .where(eq(schema.publishAttempt.targetId, targetId))
    .orderBy(schema.publishAttempt.number);
