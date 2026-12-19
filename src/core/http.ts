import "server-only";

import { explainError } from "@/connectors";

/**
 * There is no log-in yet, so only this app's own pages may call the API.
 * Another website open in the same browser can't send a custom header without CORS approval,
 * and it can't fake the Origin header.
 */
export function refuseOtherSites(request: Request): Response | null {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  let sameOrigin = origin === null && request.method === "GET";
  if (origin !== null && host !== null) {
    try {
      sameOrigin = new URL(origin).host === host;
    } catch {
      sameOrigin = false; // for example the origin "null"
    }
  }
  if (!sameOrigin || request.headers.get("x-postone") !== "1") {
    return Response.json({ error: "Not allowed." }, { status: 403 });
  }
  return null;
}

export function badRequest(message: string) {
  return Response.json({ error: message }, { status: 400 });
}

/** The partner failed or didn't answer. */
export function partnerError(e: unknown) {
  return Response.json({ error: explainError(e) }, { status: 502 });
}

export const noKey = () => Response.json({ error: "The Upload-Post API key is not set." }, { status: 503 });
