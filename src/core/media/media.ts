import "server-only";

import { randomUUID } from "node:crypto";
import { and, eq, exists, isNull, lt, not, notExists, notInArray, or, sql } from "drizzle-orm";
import { z } from "zod";
import { UserError } from "@/core/user-error";
import { db, schema } from "@/db";
import type { StartUploadAnswer } from "@/lib/api-types";
import { after, DAY } from "@/lib/time";
import { log } from "@/server/log";
import * as storage from "@/server/storage";

const { mediaAsset, post, postMedia, postTarget } = schema;

const MB = 1024 * 1024;
export const VIDEO_MAX_BYTES = 1024 * MB;
export const PHOTO_MAX_BYTES = 4 * MB; // the browser makes photos smaller first
const KEEP_AFTER_FINISH_DAYS = 7;
const KEEP_UNUSED_DAYS = 2;

const TYPES = { video: ["video/mp4", "video/quicktime", "video/webm"], photo: ["image/jpeg"] };

export const startUploadSchema = z
  .object({
    kind: z.enum(["video", "photo"]),
    mimeType: z.string(),
    sizeBytes: z.number().int().positive(),
    width: z.number().int().min(1).max(20_000),
    height: z.number().int().min(1).max(20_000),
    seconds: z.number().positive().max(100_000).optional(),
  })
  .refine((m) => TYPES[m.kind].includes(m.mimeType), "uploadWrongType")
  .refine((m) => m.sizeBytes <= (m.kind === "video" ? VIDEO_MAX_BYTES : PHOTO_MAX_BYTES), "uploadTooBig")
  .refine((m) => m.kind === "photo" || m.seconds !== undefined, "videoUnreadable");

export const partsSchema = z.object({ numbers: z.array(z.number().int().min(1).max(10_000)).min(1).max(20) });

export async function startUpload(
  workspaceId: string,
  input: z.infer<typeof startUploadSchema>,
): Promise<StartUploadAnswer> {
  const id = randomUUID();
  const key = `media/${randomUUID()}`; // says nothing about the creator or the file
  const uploadId = await storage.startUpload(key, input.mimeType);
  await db()
    .insert(mediaAsset)
    .values({
      id,
      workspaceId,
      r2Key: key,
      kind: input.kind === "video" ? "VIDEO" : "PHOTO",
      mimeType: input.mimeType,
      sizeBytes: input.sizeBytes,
      width: input.width,
      height: input.height,
      seconds: input.seconds,
      uploadId,
    });
  return { mediaId: id, partBytes: storage.PART_BYTES, parts: Math.ceil(input.sizeBytes / storage.PART_BYTES) };
}

async function ownUpload(workspaceId: string, mediaId: string) {
  const [media] = await db()
    .select()
    .from(mediaAsset)
    .where(and(eq(mediaAsset.id, mediaId), eq(mediaAsset.workspaceId, workspaceId), isNull(mediaAsset.deletedAt)));
  if (!media) throw new UserError(404, "notFound");
  return media;
}

export async function uploadedParts(workspaceId: string, mediaId: string): Promise<{ done: number[] }> {
  const media = await ownUpload(workspaceId, mediaId);
  if (!media.uploadId) return { done: [] };
  return { done: (await storage.listParts(media.r2Key, media.uploadId)).map((p) => p.PartNumber) };
}

export async function partLinks(workspaceId: string, mediaId: string, numbers: number[]) {
  const { r2Key, uploadId, sizeBytes } = await ownUpload(workspaceId, mediaId);
  if (!uploadId) throw new UserError(409, "changedMeanwhile");
  const last = Math.ceil(sizeBytes / storage.PART_BYTES);
  if (numbers.some((n) => n > last)) throw new UserError(400, "invalid");
  const links = await Promise.all(numbers.map(async (n) => [n, await storage.partLink(r2Key, uploadId, n)] as const));
  return { links: Object.fromEntries(links) };
}

/** What the file really is, from its first bytes. The browser can say anything. */
export function realType(head: Uint8Array): "video" | "photo" | null {
  const ascii = (from: number, to: number) => String.fromCharCode(...head.slice(from, to));
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return "photo"; // JPEG
  if (ascii(4, 8) === "ftyp") {
    // HEIC and AVIF photos use the same container as MP4.
    return /^(heic|heix|hevc|mif1|msf1|avif|avis)$/.test(ascii(8, 12)) ? null : "video";
  }
  if (["moov", "mdat", "wide", "free"].includes(ascii(4, 8))) return "video"; // older MOV
  if (head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) return "video"; // WebM
  return null;
}

/** Joins the parts and checks the real size and type. Fine to call twice. */
export async function finishUpload(workspaceId: string, mediaId: string): Promise<void> {
  const media = await ownUpload(workspaceId, mediaId);
  if (media.uploaded) return;
  if (media.uploadId) {
    // After a lost answer the parts can be joined already. Then the file itself is checked below.
    const parts = await storage.listParts(media.r2Key, media.uploadId).catch(() => null);
    if (parts) {
      const size = parts.reduce((sum, p) => sum + p.Size, 0);
      if (size !== media.sizeBytes) throw new UserError(409, "uploadIncomplete");
      await storage.finishUpload(media.r2Key, media.uploadId, parts);
    }
  }
  const file = await storage.inspectFile(media.r2Key);
  if (!file) throw new UserError(409, "uploadIncomplete");
  if (file.size !== media.sizeBytes || realType(file.head) !== media.kind.toLowerCase()) {
    await removeFile(media);
    throw new UserError(400, "uploadWrongType");
  }
  await db().update(mediaAsset).set({ uploaded: true, uploadId: null }).where(eq(mediaAsset.id, media.id));
}

const usedByPost = () =>
  db()
    .select({ one: sql`1` })
    .from(postMedia)
    .where(eq(postMedia.mediaId, mediaAsset.id));

/** The creator took the file out again before posting. */
export async function deleteUnused(workspaceId: string, mediaId: string): Promise<void> {
  const [media] = await db()
    .update(mediaAsset)
    .set({ deletedAt: new Date() })
    .where(and(eq(mediaAsset.id, mediaId), eq(mediaAsset.workspaceId, workspaceId), notExists(usedByPost())))
    .returning();
  if (!media) throw new UserError(404, "notFound");
  await removeFile(media);
}

type Media = typeof mediaAsset.$inferSelect;

/** The row is marked first, so a file that couldn't be deleted now is found again by the next cleanup. */
export async function removeFile(media: Media): Promise<void> {
  await db()
    .update(mediaAsset)
    .set({ deletedAt: media.deletedAt ?? new Date() })
    .where(eq(mediaAsset.id, media.id));
  if (media.uploadId) await storage.abortUpload(media.r2Key, media.uploadId);
  await storage.deleteFile(media.r2Key);
  await db().update(mediaAsset).set({ uploaded: false, uploadId: null }).where(eq(mediaAsset.id, media.id));
}

/**
 * Deletes files that nothing needs any more. The posts decide, not the age of the file: a post planned for next
 * month keeps its video, and so does one that still needs the creator (Architecture, section 8).
 */
export async function cleanUpFiles(now = new Date()): Promise<number> {
  const finished = ["LIVE", "FAILED", "CANCELED"] as const;
  const stillNeeded = db()
    .select({ one: sql`1` })
    .from(postMedia)
    .innerJoin(post, eq(post.id, postMedia.postId))
    .innerJoin(postTarget, eq(postTarget.postId, post.id))
    .where(
      and(
        eq(postMedia.mediaId, mediaAsset.id),
        or(
          notInArray(postTarget.status, [...finished]),
          sql`${postTarget.updatedAt} > ${after(now, -KEEP_AFTER_FINISH_DAYS * DAY).toISOString()}::timestamptz`,
        ),
      ),
    );

  const marked = await db()
    .update(mediaAsset)
    .set({ deletedAt: now })
    .where(
      and(
        isNull(mediaAsset.deletedAt),
        not(exists(stillNeeded)),
        // A file no post uses yet: the creator may still be writing the caption.
        or(exists(usedByPost()), lt(mediaAsset.createdAt, after(now, -KEEP_UNUSED_DAYS * DAY))),
      ),
    )
    .returning({ id: mediaAsset.id });

  // Also the ones that an earlier cleanup marked but couldn't delete.
  const waiting = await db()
    .select()
    .from(mediaAsset)
    .where(and(not(isNull(mediaAsset.deletedAt)), or(mediaAsset.uploaded, not(isNull(mediaAsset.uploadId)))))
    .limit(500);
  for (const media of waiting) {
    try {
      await removeFile(media);
    } catch (e) {
      log.warn({ mediaId: media.id, error: e instanceof Error ? e.name : "" }, "file not deleted, trying again later");
    }
  }
  return marked.length;
}
