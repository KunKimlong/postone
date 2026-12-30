import type { Problem } from "@/platforms";

// Calls to PostOne's own API from the browser. The header proves the call comes from our own pages.
// Every error becomes a Problem, shown with the words in messages/*.json under "problems".

export class ApiError extends Error {
  constructor(
    /** 0: no answer. The call may or may not have arrived. */
    readonly status: number,
    readonly problem: Problem,
    /** For a new post: what is wrong for each account. */
    readonly targets?: Record<string, Problem[]>,
  ) {
    super(problem.key);
  }
}

const BY_STATUS: Record<number, string> = {
  400: "invalid",
  401: "notLoggedIn",
  403: "notAllowed",
  404: "notFound",
  409: "changedMeanwhile",
  413: "uploadTooBig",
  429: "tooManyRequests",
};

/** Better Auth answers { code }, our own API answers { error: Problem }. */
const BY_LOGIN_CODE: Record<string, string> = {
  INVALID_PASSWORD: "wrongPassword",
  PASSWORD_TOO_SHORT: "passwordTooShort",
  PASSWORD_TOO_LONG: "passwordTooLong",
};

type Options = { method?: "GET" | "POST" | "PATCH" | "DELETE"; json?: unknown; signal?: AbortSignal };

export async function api<T>(path: string, { method = "GET", json, signal }: Options = {}): Promise<T> {
  let res: Response;
  let data: unknown;
  try {
    res = await fetch(path, {
      method,
      headers: { "x-postone": "1", ...(json === undefined ? {} : { "Content-Type": "application/json" }) },
      body: json === undefined ? undefined : JSON.stringify(json),
      cache: "no-store",
      signal,
    });
    data = await res.json().catch(() => null);
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new ApiError(0, { key: "connectionLost" });
  }
  if (res.ok) return data as T;

  const body = (typeof data === "object" && data !== null ? data : {}) as {
    error?: Problem;
    code?: string;
    targets?: Record<string, Problem[]>;
  };
  const known = body.code && Object.hasOwn(BY_LOGIN_CODE, body.code) ? BY_LOGIN_CODE[body.code] : undefined;
  const problem =
    typeof body.error?.key === "string" ? body.error : { key: known ?? BY_STATUS[res.status] ?? "serverError" };
  if (res.status === 401 && problem.key === "notLoggedIn") {
    // A full load, so nothing of the old session stays on the screen.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign(`/login?next=${encodeURIComponent(window.location.pathname)}`);
  }
  throw new ApiError(res.status, problem, body.targets);
}

export const problemOf = (e: unknown): Problem => (e instanceof ApiError ? e.problem : { key: "serverError" });
