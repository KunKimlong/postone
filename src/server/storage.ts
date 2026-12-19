import "server-only";

import { GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { env } from "@/server/env";

// Cloudflare R2: a private bucket with random file names (Architecture, section 8).
// Used from task B5. Not tested against R2 yet: it needs the Cloudflare account.

function r2() {
  const e = env();
  if (!e.R2_ACCOUNT_ID || !e.R2_ACCESS_KEY_ID || !e.R2_SECRET_ACCESS_KEY || !e.R2_BUCKET) {
    throw new Error("R2 is not set up. Add the R2_ settings from .env.example.");
  }
  const client = new S3Client({
    region: "auto",
    endpoint: `https://${e.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId: e.R2_ACCESS_KEY_ID, secretAccessKey: e.R2_SECRET_ACCESS_KEY },
  });
  return { client, bucket: e.R2_BUCKET };
}

/** A link the browser uses to upload one file straight to R2. */
export async function uploadLink(key: string, contentType: string, minutes = 30): Promise<string> {
  const { client, bucket } = r2();
  return getSignedUrl(client, new PutObjectCommand({ Bucket: bucket, Key: key, ContentType: contentType }), {
    expiresIn: minutes * 60,
  });
}

/** A new link for each publish attempt, valid for 6 hours. */
export async function downloadLink(key: string, hours = 6): Promise<string> {
  const { client, bucket } = r2();
  return getSignedUrl(client, new GetObjectCommand({ Bucket: bucket, Key: key }), { expiresIn: hours * 3600 });
}
