import "server-only";

// The only file that holds the Upload-Post key. It never reaches the browser.

const API = "https://api.upload-post.com";
const TIMEOUT_MS = 120_000;

export function uploadPostKey(): string | undefined {
  return process.env.UPLOAD_POST_API_KEY || undefined;
}

/** The Upload-Post profile that holds the connected accounts. Never a person's name or email. */
export function uploadPostProfile(): string {
  return process.env.UPLOAD_POST_PROFILE || "postone-test";
}

export class UploadPostError extends Error {
  constructor(
    readonly status: number,
    readonly code: string | undefined,
    message: string,
  ) {
    super(message);
  }
}

/** No HTTP answer at all: a timeout or a lost connection. The request may or may not have arrived. */
export class NoAnswerError extends Error {}

type Body = { json: unknown } | { form: FormData } | undefined;

export async function callUploadPost<T>(
  method: "GET" | "POST" | "DELETE",
  path: string,
  body?: Body,
  headers: Record<string, string> = {},
): Promise<T> {
  const key = uploadPostKey();
  if (!key) throw new UploadPostError(0, "missing_api_key", "The Upload-Post API key is not set.");

  const init: RequestInit = {
    method,
    headers: { Authorization: `Apikey ${key}`, ...headers },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store",
  };
  if (body && "json" in body) {
    init.body = JSON.stringify(body.json);
    (init.headers as Record<string, string>)["Content-Type"] = "application/json";
  } else if (body && "form" in body) {
    init.body = body.form;
  }

  let res: Response;
  try {
    res = await fetch(`${API}${path}`, init);
  } catch {
    throw new NoAnswerError("No answer from Upload-Post.");
  }

  const text = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    // Not JSON, for example an HTML error page from a proxy.
  }

  if (!res.ok) {
    const code = (data.error_code ?? data.code) as string | undefined;
    const message = (data.message ?? data.error ?? `Upload-Post answered ${res.status}.`) as string;
    throw new UploadPostError(res.status, code, message);
  }
  return data as T;
}
