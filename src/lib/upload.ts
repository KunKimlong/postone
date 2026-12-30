import { api, ApiError } from "@/lib/api";
import type { StartUploadAnswer, StartUploadInput } from "@/lib/api-types";

// Sends a file in parts straight to storage (Architecture, section 8). A lost connection repeats one part of
// 10 MB, not the whole video. It keeps trying until nothing at all has arrived for 10 minutes.

const AT_ONCE = 3;
const GIVE_UP_MS = 10 * 60_000;
const MAX_WAIT_MS = 30_000;

type Progress = (sentBytes: number) => void;

/** Waits longer after each failure, and goes on at once when the phone is online again. */
function pause(tries: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      window.removeEventListener("online", done);
      signal.removeEventListener("abort", done);
      resolve();
    };
    const timer = setTimeout(done, Math.min(1000 * 2 ** tries, MAX_WAIT_MS));
    window.addEventListener("online", done);
    signal.addEventListener("abort", done);
  });
}

/** XMLHttpRequest, because fetch can't say how much of a part was sent. True if storage took the part. */
function putPart(url: string, part: Blob, signal: AbortSignal, onProgress: Progress): Promise<boolean> {
  return new Promise((resolve) => {
    const x = new XMLHttpRequest();
    const abort = () => x.abort();
    const done = (ok: boolean) => {
      signal.removeEventListener("abort", abort);
      resolve(ok);
    };
    // A connection that is silent for a minute is lost, even if the phone doesn't notice.
    let silent: ReturnType<typeof setTimeout>;
    const alive = () => {
      clearTimeout(silent);
      silent = setTimeout(abort, 60_000);
    };
    x.open("PUT", url);
    x.upload.onprogress = (e) => {
      alive();
      onProgress(e.loaded);
    };
    x.onloadend = () => {
      clearTimeout(silent);
      done(x.status >= 200 && x.status < 300);
    };
    signal.addEventListener("abort", abort);
    if (signal.aborted) return done(false);
    alive();
    x.send(part);
  });
}

/** Repeats a call to our own API while there is no answer. */
async function patiently<T>(call: () => Promise<T>, signal: AbortSignal): Promise<T> {
  const start = Date.now();
  for (let tries = 0; ; tries++) {
    signal.throwIfAborted();
    try {
      return await call();
    } catch (e) {
      // 500 can be a short problem with storage, or a mistake that stays. A few tries are enough to know.
      const temporary = e instanceof ApiError && (e.status === 0 || e.status > 500 || (e.status === 500 && tries < 4));
      if (!temporary || Date.now() - start > GIVE_UP_MS) throw e;
      await pause(tries, signal);
    }
  }
}

export async function uploadFile(
  file: Blob,
  info: StartUploadInput,
  { signal, onStart, onProgress }: { signal: AbortSignal; onStart?: (mediaId: string) => void; onProgress: Progress },
): Promise<string> {
  const { mediaId, partBytes, parts } = await patiently(
    () => api<StartUploadAnswer>("/api/media", { method: "POST", json: info, signal }),
    signal,
  );
  onStart?.(mediaId);

  const sent = new Map<number, number>();
  let lastProgress = Date.now();
  const report = (part: number, bytes: number) => {
    if (bytes > (sent.get(part) ?? 0)) lastProgress = Date.now();
    sent.set(part, bytes);
    onProgress(
      Math.min(
        [...sent.values()].reduce((a, b) => a + b, 0),
        file.size,
      ),
    );
  };

  async function sendPart(number: number, stop: AbortSignal) {
    const part = file.slice((number - 1) * partBytes, number * partBytes);
    for (let tries = 0; ; tries++) {
      stop.throwIfAborted();
      // A new link each time: an old one can be too old after a long time without connection.
      const { links } = await patiently(
        () =>
          api<{ links: Record<string, string> }>(`/api/media/${mediaId}/parts`, {
            method: "POST",
            json: { numbers: [number] },
            signal: stop,
          }),
        stop,
      );
      const url = links[String(number)];
      if (url && (await putPart(url, part, stop, (b) => report(number, b)))) return report(number, part.size);
      stop.throwIfAborted();
      if (Date.now() - lastProgress > GIVE_UP_MS) throw new ApiError(0, { key: "connectionLost" });
      report(number, 0);
      await pause(tries, stop);
    }
  }

  async function sendAll(numbers: number[]) {
    // When one part fails for good, the others stop too.
    const failed = new AbortController();
    const stop = AbortSignal.any([signal, failed.signal]);
    const waiting = [...numbers];
    const line = async () => {
      for (let n = waiting.shift(); n !== undefined; n = waiting.shift()) await sendPart(n, stop);
    };
    try {
      await Promise.all(Array.from({ length: Math.min(AT_ONCE, numbers.length) }, line));
    } catch (e) {
      failed.abort();
      throw e;
    }
  }

  let missing = Array.from({ length: parts }, (_, i) => i + 1);
  for (let round = 0; ; round++) {
    await sendAll(missing);
    try {
      await patiently(() => api(`/api/media/${mediaId}/finish`, { method: "POST", signal }), signal);
      return mediaId;
    } catch (e) {
      if (!(e instanceof ApiError) || e.problem.key !== "uploadIncomplete" || round >= 2) throw e;
      const { done } = await patiently(
        () => api<{ done: number[] }>(`/api/media/${mediaId}/parts`, { signal }),
        signal,
      );
      missing = Array.from({ length: parts }, (_, i) => i + 1).filter((n) => !done.includes(n));
    }
  }
}

/** Removes a file that isn't used by a post. If it fails, the nightly cleanup removes it. */
export function forgetUpload(mediaId: string) {
  void api(`/api/media/${mediaId}`, { method: "DELETE" }).catch(() => undefined);
}
