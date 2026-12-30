import "server-only";

import { getCreator, readUser, type Creator } from "@/core/access/session";
import { problem, refuseOtherSites, refuseTooMany } from "@/core/http";
import { log } from "@/server/log";
import { AdminError } from "./actions";

/** An admin API route. Checks everything itself: this website, logged in, admin, and the phone code turned on. */
export function adminRoute<P>(
  handler: (request: Request, admin: Creator, params: P) => Promise<unknown>,
): (request: Request, context: { params: Promise<P> }) => Promise<Response> {
  return async (request, context) => {
    const refused = refuseOtherSites(request);
    if (refused) return refused;
    const [creator, user] = [await getCreator(), await readUser()];
    if (!creator) return problem(401, "logInAgain");
    if (creator.role !== "admin" || !user?.twoFactorEnabled) return problem(403, "notAllowed");
    const tooMany = await refuseTooMany("admin", creator.userId);
    if (tooMany) return tooMany;
    try {
      return Response.json((await handler(request, creator, await context.params)) ?? { ok: true });
    } catch (e) {
      if (e instanceof AdminError) return problem(400, e.key);
      log.error({ err: e instanceof Error ? e.name : "unknown" }, "admin request failed");
      return problem(500, "serverError");
    }
  };
}
