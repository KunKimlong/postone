import { LANGUAGE_COOKIE, LANGUAGES, type Language } from "@/i18n/language";

// Calls from the log in screens. Kept apart from lib/api.ts, which goes to /login when nobody is logged in.
// The keys are in messages/auth.*.json under "auth.problems".

export type AuthProblem = { key: string; values?: Record<string, string | number> };

const BY_CODE: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "wrongLogin",
  INVALID_EMAIL: "wrongLogin",
  INVALID_PASSWORD: "wrongLogin",
  INVALID_CODE: "wrongCode",
  INVALID_BACKUP_CODE: "wrongCode",
  INVALID_TWO_FACTOR_COOKIE: "codeExpired",
  TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE: "tooManyTries",
  ACCOUNT_TEMPORARILY_LOCKED: "tooManyTries",
  INVALID_TOKEN: "linkInvalid",
  TOKEN_EXPIRED: "linkInvalid",
  HUMAN_CHECK: "humanCheck",
};

/** `human` comes from HumanCheck, on the screens that have it. */
export async function post<T>(
  path: string,
  body: unknown,
  human: string | null = "",
): Promise<{ ok: true; data: T } | { ok: false; problem: AuthProblem }> {
  if (human === null) return { ok: false, problem: { key: "humanCheck" } };
  let res: Response;
  try {
    res = await fetch(path, {
      method: "POST",
      headers: {
        "x-postone": "1",
        "Content-Type": "application/json",
        ...(human ? { "x-human-check": human } : {}),
      },
      body: JSON.stringify(body),
    });
  } catch {
    return { ok: false, problem: { key: "connectionLost" } };
  }
  const data = (await res.json().catch(() => null)) as { error?: AuthProblem; code?: string } | null;
  if (res.ok) return { ok: true, data: data as T };
  if (res.status === 429) return { ok: false, problem: { key: "tooManyTries" } };
  if (typeof data?.error?.key === "string") return { ok: false, problem: data.error };
  const code = data?.code ?? "";
  return { ok: false, problem: { key: Object.hasOwn(BY_CODE, code) ? BY_CODE[code] : "somethingWrong" } };
}

export function rememberLanguage(language: string | undefined) {
  if (!LANGUAGES.includes(language as Language)) return;
  document.cookie = `${LANGUAGE_COOKIE}=${language}; path=/; max-age=31536000; samesite=lax`;
}
