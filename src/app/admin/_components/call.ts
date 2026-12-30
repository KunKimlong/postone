// The admin page is only for Long, so its words are in English and stay here.

const WORDS: Record<string, string> = {
  checkForm: "Check the form: something is missing or wrong.",
  accountExists: "This email already has an account.",
  noPlaces: "All 25 places are used. Wait until one is free.",
  notFound: "Not found. Reload the page.",
  paymentTwice: "This bank reference is already recorded.",
  logInAgain: "Log in again.",
  notAllowed: "Not allowed. Reload the page.",
  INVALID_PASSWORD: "The password is wrong.",
  INVALID_CODE: "This code is wrong. Try the newest one.",
  TOTP_ALREADY_ENABLED: "Two-factor is already on. Reload the page.",
};

/** Throws an Error with words that can be shown. */
export async function call<T>(path: string, body?: unknown, method: "POST" | "DELETE" = "POST"): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers: { "x-postone": "1", "Content-Type": "application/json" },
      body: JSON.stringify(body ?? {}),
    });
  } catch {
    throw new Error("No connection. Look at the list before you try again: it may have worked.");
  }
  const data = (await res.json().catch(() => null)) as { error?: { key?: string }; code?: string } | null;
  if (res.ok) return data as T;
  if (res.status === 429) throw new Error("Too many tries. Wait a minute.");
  const key = data?.error?.key ?? data?.code ?? "";
  throw new Error(Object.hasOwn(WORDS, key) ? WORDS[key] : "Something went wrong. Try again.");
}

export const wordsOf = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong.");
