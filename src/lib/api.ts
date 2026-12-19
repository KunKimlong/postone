// Calls to PostOne's own API from the browser. The header proves the call comes from our own pages.

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, { ...init, headers: { "x-postone": "1", ...init.headers }, cache: "no-store" });
  } catch {
    throw new ApiError(0, "PostOne is not answering. Check your connection.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error ?? `Something went wrong (${res.status}).`);
  return data as T;
}
