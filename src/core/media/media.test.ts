import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db, schema } from "@/db";
import { after, DAY } from "@/lib/time";
import { emptyDatabase, makeCreator } from "@/test/data";
import { makePost } from "@/test/posts";
import { broken, files, uploads } from "@/test/storage";
import { cleanUpFiles, finishUpload, partLinks, realType, startUpload } from "./media";

vi.mock("@/server/storage", () => import("@/test/storage"));

const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypisom"), Buffer.alloc(988)]);
const video = { kind: "video" as const, mimeType: "video/mp4", sizeBytes: 1000, width: 1080, height: 1920, seconds: 5 };
const media = async (id: string) =>
  (await db().select().from(schema.mediaAsset).where(eq(schema.mediaAsset.id, id)))[0];
const age = (id: string, days: number) =>
  db()
    .update(schema.mediaAsset)
    .set({ createdAt: after(new Date(), -days * DAY) })
    .where(eq(schema.mediaAsset.id, id));

beforeEach(async () => {
  await emptyDatabase();
  files.clear();
  uploads.clear();
  broken.deletes = false;
});

async function upload(workspaceId: string, data: Buffer) {
  const { mediaId } = await startUpload(workspaceId, video);
  uploads.get((await media(mediaId)).uploadId!)!.parts.set(1, data);
  return mediaId;
}

describe("uploading", () => {
  it("accepts a real video, also when finishing is asked twice", async () => {
    const { workspace } = await makeCreator();
    const id = await upload(workspace.id, MP4);
    await finishUpload(workspace.id, id);
    await finishUpload(workspace.id, id);
    expect(await media(id)).toMatchObject({ uploaded: true, uploadId: null });
  });

  it("refuses a file that is not what the browser said, and deletes it", async () => {
    const { workspace } = await makeCreator();
    const id = await upload(workspace.id, Buffer.alloc(1000, "<html>"));
    await expect(finishUpload(workspace.id, id)).rejects.toThrow("uploadWrongType");
    expect(files.size).toBe(0);
  });

  it("refuses an upload with a part missing", async () => {
    const { workspace } = await makeCreator();
    const id = await upload(workspace.id, MP4.subarray(0, 500));
    await expect(finishUpload(workspace.id, id)).rejects.toThrow("uploadIncomplete");
  });

  it("gives no link for a part outside the file", async () => {
    const { workspace } = await makeCreator();
    const { mediaId } = await startUpload(workspace.id, video);
    await expect(partLinks(workspace.id, mediaId, [2])).rejects.toThrow("invalid");
  });

  it("knows a file by its first bytes", () => {
    expect(realType(MP4)).toBe("video");
    expect(realType(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe("photo");
    expect(realType(Buffer.from("    ftypheic"))).toBeNull();
    expect(realType(Buffer.from("PK\u0003\u0004 zip file"))).toBeNull();
    expect(realType(Buffer.alloc(0))).toBeNull();
  });
});

describe("cleaning up", () => {
  const old = after(new Date(), -8 * DAY);

  it("keeps the file of a post planned 30 days ahead, however old the file is", async () => {
    const { mediaId } = await makePost({
      platform: "tiktok",
      status: "SCHEDULED",
      runAt: after(new Date(), 30 * DAY),
      updatedAt: old,
    });
    await age(mediaId!, 40);
    await cleanUpFiles();
    expect((await media(mediaId!)).deletedAt).toBeNull();
  });

  it.each(["NEEDS_ACTION", "PUBLISHING", "QUEUED"] as const)("keeps the file while a post is %s", async (status) => {
    const { mediaId } = await makePost({ platform: "tiktok", status, updatedAt: old });
    await cleanUpFiles();
    expect((await media(mediaId!)).deletedAt).toBeNull();
  });

  it("deletes the file 7 days after the last account is done, not before", async () => {
    const done = await makePost({ platform: "tiktok", status: "LIVE", updatedAt: old });
    const recent = await makePost({ platform: "tiktok", status: "FAILED", updatedAt: after(new Date(), -6 * DAY) });
    await cleanUpFiles();
    expect(await media(done.mediaId!)).toMatchObject({ uploaded: false, deletedAt: expect.any(Date) });
    expect((await media(recent.mediaId!)).deletedAt).toBeNull();
  });

  it("deletes files that were never used after 2 days, also half uploads", async () => {
    const { workspace } = await makeCreator();
    const half = await upload(workspace.id, MP4);
    const fresh = await upload(workspace.id, MP4);
    await age(half, 3);
    await cleanUpFiles();
    expect((await media(half)).deletedAt).not.toBeNull();
    expect((await media(fresh)).deletedAt).toBeNull();
    expect(uploads.size).toBe(1);
  });

  it("tries again when the storage was down", async () => {
    const { mediaId } = await makePost({ platform: "tiktok", status: "LIVE", updatedAt: old });
    const { r2Key } = await media(mediaId!);
    files.set(r2Key, MP4);
    broken.deletes = true;
    await cleanUpFiles();
    expect(files.has(r2Key)).toBe(true);
    broken.deletes = false;
    await cleanUpFiles();
    expect(files.has(r2Key)).toBe(false);
  });
});
