import "server-only";

import { randomBytes } from "node:crypto";
import type { MediaFile } from "../types";

// Calls to Telegram's Bot API. The bot's token is part of the address, so an address is never logged or kept in
// an error.

const TIMEOUT_MS = 30_000;

export const TOKEN = /^\d{5,20}:[\w-]{30,100}$/;

/**
 * Telegram has no codes for these, only words "that can change". Every refusal means "not posted", so a wrong guess
 * here only changes what the creator reads.
 */
const WORDS: [RegExp, Refused][] = [
  [/chat not found|chat_id_invalid|channel_invalid|upgraded to a supergroup/i, "chat"],
  [/not enough rights|no rights|administrator rights|admin_required|_forbidden|not a member|restricted/i, "rights"],
  [/too big|too large|photo_|image_|video_|wrong file|dimensions|media_|non-empty/i, "file"],
  [/too long|text is empty/i, "text"],
];
type Refused = "chat" | "rights" | "file" | "text" | "other";

/** Telegram answered "no", or a server on the way did. */
export class TelegramError extends Error {
  constructor(
    readonly status: number,
    readonly refused: Refused | null, // null: not Telegram's own answer
  ) {
    super(`tg_${status}${refused && refused !== "other" ? `_${refused}` : ""}`); // never their words
  }
}

/** No answer. `complete`: the whole request may have reached Telegram, so it may have been posted. */
export class NoAnswerError extends Error {
  constructor(
    readonly complete: boolean,
    readonly storage = false,
  ) {
    super("No answer from Telegram.");
  }
}

/** The connection was never made, so nothing was sent. */
const NOT_CONNECTED = ["ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED", "ENETUNREACH", "UND_ERR_CONNECT_TIMEOUT"];
const neverConnected = (e: unknown) => {
  const cause = e instanceof Error ? (e.cause as { code?: unknown } | undefined) : undefined;
  return typeof cause?.code === "string" && NOT_CONNECTED.includes(cause.code);
};

type Fields = Record<string, string | number | boolean>;
export type NamedFile = { field: string; fileName: string; file: MediaFile };

/**
 * The files go straight from our storage to Telegram, without keeping them in memory. `state.complete` turns true
 * right before the last bytes are handed over. Without those bytes, Telegram can't use the request.
 */
function form(fields: Fields, files: NamedFile[], signal: AbortSignal) {
  const state = { complete: false, storage: false };
  const line = `--${randomBytes(24).toString("hex")}`;
  const text = (value: string) => new TextEncoder().encode(value);
  const start = text(
    Object.entries(fields)
      .map(([name, value]) => `${line}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`)
      .join(""),
  );
  const heads = files.map(({ field, fileName, file }) =>
    text(
      `${line}\r\nContent-Disposition: form-data; name="${field}"; filename="${fileName}"\r\n` +
        `Content-Type: ${file.mimeType}\r\n\r\n`,
    ),
  );
  const fileEnd = text("\r\n");
  const end = text(`${line}--\r\n`);
  const length =
    start.length + files.reduce((sum, f, i) => sum + heads[i].length + f.file.sizeBytes + fileEnd.length, end.length);

  async function* parts() {
    yield start;
    for (const [i, { file }] of files.entries()) {
      yield heads[i];
      let read = 0;
      try {
        const res = await fetch(await file.link(), { signal });
        if (!res.ok || !res.body) throw new Error("storage");
        for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
          read += chunk.length;
          yield chunk;
        }
        if (read !== file.sizeBytes) throw new Error("storage");
      } catch (e) {
        state.storage = true;
        throw e;
      }
      yield fileEnd;
    }
    state.complete = true;
    yield end;
  }
  const source = parts();
  const body = new ReadableStream<Uint8Array>(
    {
      async pull(controller) {
        const { done, value } = await source.next();
        if (done) controller.close();
        else controller.enqueue(value);
      },
      async cancel() {
        await source.return(undefined);
      },
    },
    { highWaterMark: 0 }, // nothing is read ahead, so `complete` is never too early
  );
  const headers = {
    "Content-Type": `multipart/form-data; boundary=${line.slice(2)}`,
    "Content-Length": String(length),
  };
  return { state, init: { body, headers, duplex: "half" as const } };
}

export async function call<T>(
  token: string,
  method: string,
  fields: Fields = {},
  files: NamedFile[] = [],
  timeout = TIMEOUT_MS,
): Promise<T> {
  const signal = AbortSignal.timeout(timeout);
  const { state, init } = files.length
    ? form(fields, files, signal)
    : {
        state: { complete: true, storage: false },
        init: { body: JSON.stringify(fields), headers: { "Content-Type": "application/json" } },
      };
  let status: number;
  let text: string;
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      cache: "no-store",
      redirect: "manual",
      signal,
      ...init,
    });
    status = res.status;
    text = await res.text();
  } catch (e) {
    throw new NoAnswerError(state.complete && !neverConnected(e), state.storage);
  }
  let data: { ok?: unknown; result?: unknown; error_code?: unknown; description?: unknown } | null = null;
  try {
    data = JSON.parse(text);
  } catch {
    // for example an HTML error page
  }
  if (data?.ok === true) return data.result as T;
  if (data?.ok === false) {
    const words = String(data.description);
    const refused = WORDS.find(([pattern]) => pattern.test(words))?.[1] ?? "other";
    throw new TelegramError(Number(data.error_code) || status, refused);
  }
  if (status >= 400) throw new TelegramError(status, null);
  throw new NoAnswerError(true);
}
