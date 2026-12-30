import "server-only";

import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { env } from "./env";

// Locks a secret before it is saved, so a copy of the database can't be used to post for a creator.
// The key comes from AUTH_SECRET. If AUTH_SECRET changes, every creator must connect again.

const key = (purpose: string) => Buffer.from(hkdfSync("sha256", env().AUTH_SECRET, "postone", purpose, 32));

/** `purpose` must be the same for opening: a sealed value can't be used in another place. */
export function seal(purpose: string, text: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(purpose), iv);
  const data = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64url");
}

/** Null if it was changed, or sealed with another key. */
export function unseal(purpose: string, sealed: string): string | null {
  try {
    const all = Buffer.from(sealed, "base64url");
    const decipher = createDecipheriv("aes-256-gcm", key(purpose), all.subarray(0, 12), { authTagLength: 16 });
    decipher.setAuthTag(all.subarray(12, 28));
    return Buffer.concat([decipher.update(all.subarray(28)), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}
