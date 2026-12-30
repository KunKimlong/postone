import "server-only";

import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListPartsCommand,
  S3Client,
  UploadPartCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { env } from "@/server/env";

// Cloudflare R2: a private bucket with random file names (Architecture, section 8).
// On your own computer, STORAGE_ENDPOINT points at the storage in docker-compose.yml.

/** 10 MB: a lost connection repeats one part, not the whole video. */
export const PART_BYTES = 10 * 1024 * 1024;

const store = globalThis as unknown as { __postoneS3?: S3Client };

function storage() {
  const e = env();
  const endpoint =
    e.STORAGE_ENDPOINT ?? (e.R2_ACCOUNT_ID ? `https://${e.R2_ACCOUNT_ID}.r2.cloudflarestorage.com` : undefined);
  if (!endpoint || !e.R2_ACCESS_KEY_ID || !e.R2_SECRET_ACCESS_KEY || !e.R2_BUCKET) {
    throw new Error("File storage is not set up. Add the R2_ settings from .env.example.");
  }
  store.__postoneS3 ??= new S3Client({
    region: "auto",
    endpoint,
    forcePathStyle: Boolean(e.STORAGE_ENDPOINT),
    credentials: { accessKeyId: e.R2_ACCESS_KEY_ID, secretAccessKey: e.R2_SECRET_ACCESS_KEY },
    // The browser can't add the SDK's own checksum to a signed part.
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
  return { client: store.__postoneS3, Bucket: e.R2_BUCKET };
}

export async function startUpload(Key: string, ContentType: string): Promise<string> {
  const { client, Bucket } = storage();
  const r = await client.send(new CreateMultipartUploadCommand({ Bucket, Key, ContentType }));
  if (!r.UploadId) throw new Error("Storage gave no upload ID.");
  return r.UploadId;
}

/** A link the browser uses to send one part straight to storage. */
export function partLink(Key: string, UploadId: string, PartNumber: number): Promise<string> {
  const { client, Bucket } = storage();
  return getSignedUrl(client, new UploadPartCommand({ Bucket, Key, UploadId, PartNumber }), { expiresIn: 3600 });
}

/** The parts that arrived, read from storage and not from the browser. */
export async function listParts(Key: string, UploadId: string) {
  const { client, Bucket } = storage();
  const parts: { PartNumber: number; ETag: string; Size: number }[] = [];
  let marker: string | undefined;
  do {
    const r = await client.send(new ListPartsCommand({ Bucket, Key, UploadId, PartNumberMarker: marker }));
    for (const p of r.Parts ?? []) {
      if (p.PartNumber && p.ETag) parts.push({ PartNumber: p.PartNumber, ETag: p.ETag, Size: p.Size ?? 0 });
    }
    marker = r.IsTruncated ? r.NextPartNumberMarker : undefined;
  } while (marker);
  return parts.sort((a, b) => a.PartNumber - b.PartNumber);
}

export async function finishUpload(Key: string, UploadId: string, parts: { PartNumber: number; ETag: string }[]) {
  const { client, Bucket } = storage();
  await client.send(
    new CompleteMultipartUploadCommand({
      Bucket,
      Key,
      UploadId,
      MultipartUpload: { Parts: parts.map(({ PartNumber, ETag }) => ({ PartNumber, ETag })) },
    }),
  );
}

const isMissing = (e: unknown) =>
  e instanceof Error &&
  ("$metadata" in e
    ? (e.$metadata as { httpStatusCode?: number }).httpStatusCode === 404
    : ["NoSuchKey", "NotFound", "NoSuchUpload"].includes(e.name));

export async function abortUpload(Key: string, UploadId: string): Promise<void> {
  const { client, Bucket } = storage();
  try {
    await client.send(new AbortMultipartUploadCommand({ Bucket, Key, UploadId }));
  } catch (e) {
    if (!isMissing(e)) throw e;
  }
}

/** The real size and the first bytes, to check what was really uploaded. Null if the file isn't there. */
export async function inspectFile(Key: string): Promise<{ size: number; head: Uint8Array } | null> {
  const { client, Bucket } = storage();
  try {
    const meta = await client.send(new HeadObjectCommand({ Bucket, Key }));
    const first = await client.send(new GetObjectCommand({ Bucket, Key, Range: "bytes=0-63" }));
    return { size: meta.ContentLength ?? 0, head: (await first.Body?.transformToByteArray()) ?? new Uint8Array() };
  } catch (e) {
    if (isMissing(e)) return null;
    throw e;
  }
}

/** Deleting a file that is already gone is fine, so every step can be repeated. */
export async function deleteFile(Key: string): Promise<void> {
  const { client, Bucket } = storage();
  await client.send(new DeleteObjectCommand({ Bucket, Key }));
}

/** A new link for each publish attempt, valid for 6 hours. */
export function downloadLink(Key: string, hours = 6): Promise<string> {
  const { client, Bucket } = storage();
  return getSignedUrl(client, new GetObjectCommand({ Bucket, Key }), { expiresIn: hours * 3600 });
}
