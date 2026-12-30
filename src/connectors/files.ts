import "server-only";

import type { MediaFile } from "./types";

/** Some bytes of a file from our storage, first and last included. Null when the storage doesn't give all of them. */
export async function readBytes(
  file: MediaFile,
  first: number,
  last: number,
  signal: AbortSignal,
): Promise<ArrayBuffer | null> {
  try {
    const res = await fetch(await file.link(), { headers: { Range: `bytes=${first}-${last}` }, signal });
    const body = await res.arrayBuffer();
    return res.ok && body.byteLength === last - first + 1 ? body : null;
  } catch {
    return null;
  }
}
