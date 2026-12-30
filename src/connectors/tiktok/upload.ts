import "server-only";

import type { MediaFile } from "../types";

// The video goes to TikTok in pieces, in order. TikTok posts it only after the last piece arrived, so everything
// that goes wrong before the last piece is certainly "not posted".

const MB = 1024 * 1024;
const PIECE = 10 * MB; // TikTok takes 5 to 64 MB; the last one can be up to 128 MB
const TRIES = 3;

/** The rest that doesn't fill a piece is added to the last one. */
export function pieces(size: number): { chunkSize: number; ranges: [first: number, last: number][] } {
  const count = Math.max(1, Math.floor(size / PIECE));
  const chunkSize = count === 1 ? size : PIECE;
  return {
    chunkSize,
    ranges: Array.from({ length: count }, (_, i) => [
      i * chunkSize,
      i === count - 1 ? size - 1 : (i + 1) * chunkSize - 1,
    ]),
  };
}

export type Upload = "done" | "stopped" | "storage" | "unknown";

/** "stopped" and "storage": the last piece was never sent. "unknown": it was sent, without a clear answer. */
export async function uploadVideo(uploadUrl: string, file: MediaFile, deadline: AbortSignal): Promise<Upload> {
  const { ranges } = pieces(file.sizeBytes);
  for (const [i, [first, last]] of ranges.entries()) {
    const isLast = i === ranges.length - 1;
    const length = last - first + 1;
    let body: ArrayBuffer;
    try {
      const res = await fetch(await file.link(), { headers: { Range: `bytes=${first}-${last}` }, signal: deadline });
      body = await res.arrayBuffer();
      if (!res.ok || body.byteLength !== length) return "storage";
    } catch {
      return deadline.aborted ? "stopped" : "storage";
    }

    for (let attempt = 1; ; attempt++) {
      if (deadline.aborted) return "stopped";
      let status = 0;
      try {
        const res = await fetch(uploadUrl, {
          method: "PUT",
          headers: { "Content-Type": file.mimeType, "Content-Range": `bytes ${first}-${last}/${file.sizeBytes}` },
          body,
          signal: deadline,
        });
        status = res.status;
        await res.body?.cancel();
      } catch {
        // No answer.
      }
      // The last piece is never sent twice by ourselves: the status call says what became of it.
      if (isLast) return status === 201 ? "done" : "unknown";
      if (status === 206) break;
      // 416: TikTok already has this piece, only its answer was lost. The next piece shows if that is true.
      if (status === 416 && attempt > 1) break;
      const canRepeat = status === 0 || status >= 500;
      if (!canRepeat || attempt === TRIES) return "stopped";
    }
  }
  return "stopped"; // not reached: there is always a last piece
}
