import "server-only";

import type { ZodType } from "zod";
import { ConnectorError } from "@/connectors";
import { getCreator, type Creator } from "@/core/access/session";
import { UserError } from "@/core/user-error";
import { countRequest, type LimitName } from "@/server/limits";
import { log } from "@/server/log";

export function problem(status: number, key: string, values?: Record<string, string | number>) {
  return Response.json({ error: { key, values } }, { status });
}

/** Counts this request. The answer to send when it was one too many, or null. */
export async function refuseTooMany(limit: LimitName, who: string, key = "tooManyRequests"): Promise<Response | null> {
  const { allowed, retryAfter } = await countRequest(limit, who);
  if (allowed) return null;
  const answer = problem(429, key);
  answer.headers.set("Retry-After", String(retryAfter));
  return answer;
}

/**
 * Only this app's own pages may call the API. Another website open in the same browser can't send a custom
 * header without CORS approval, and it can't fake the Origin header.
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
  return sameOrigin && request.headers.get("x-postone") === "1" ? null : problem(403, "notAllowed");
}

/** Turns a known mistake into an answer. Anything else is logged without its content. */
export function answerError(e: unknown): Response {
  if (e instanceof UserError) {
    return Response.json({ error: { key: e.key, values: e.values }, ...e.more }, { status: e.status });
  }
  if (e instanceof ConnectorError) {
    log.warn({ group: e.failure.group, code: e.failure.code }, "partner problem");
    return problem(e.failure.group === "ours" ? 503 : 502, "partnerDown");
  }
  // The message of a database error can hold the caption, so only its name and code are logged.
  const code = e instanceof Error && "code" in e ? String(e.code) : undefined;
  log.error({ error: e instanceof Error ? e.name : typeof e, code }, "request failed");
  return problem(500, "serverError");
}

type Context<P> = { params: Promise<P> };

/**
 * An API route for a creator who is logged in. Every query below it must use creator.workspace.id.
 * `limit` is how often one creator may call it (server/limits.ts).
 */
export function creatorRoute<P = Record<string, never>>(
  handler: (input: { request: Request; creator: Creator; params: P }) => Promise<unknown>,
  limit: LimitName = "api",
) {
  return async (request: Request, context: Context<P>): Promise<Response> => {
    const refused = refuseOtherSites(request);
    if (refused) return refused;
    try {
      const creator = await getCreator();
      if (!creator) return problem(401, "notLoggedIn");
      const tooMany = await refuseTooMany(limit, creator.userId);
      if (tooMany) return tooMany;
      const answer = await handler({ request, creator, params: await context.params });
      return answer instanceof Response ? answer : Response.json(answer ?? { ok: true });
    } catch (e) {
      return answerError(e);
    }
  };
}

/** Reads and checks a JSON body. `key` is the problem shown when it is wrong. */
export async function readJson<T>(request: Request, schema: ZodType<T>, key = "invalid"): Promise<T> {
  const parsed = schema.safeParse(await request.json().catch(() => undefined));
  if (parsed.success) return parsed.data;
  // Our own problem keys can be the message of a rule in the schema.
  const message = parsed.error.issues[0]?.message ?? "";
  throw new UserError(400, /^[a-z][A-Za-z]+$/.test(message) ? message : key);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** An ID from the address. A wrong one is "not found", not a database error. */
export function uuid(value: string): string {
  if (!UUID.test(value)) throw new UserError(404, "notFound");
  return value.toLowerCase();
}
