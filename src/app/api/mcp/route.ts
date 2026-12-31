import { requireMcpAuth } from "@better-auth/mcp";
import { workspaceForApp } from "@/core/apps/apps";
import { answerApp } from "@/core/apps/tools";
import { problem, refuseTooMany } from "@/core/http";
import { appAddress, appsPossible, READ_SCOPE } from "@/server/app-address";
import { auth } from "@/server/auth";
import { env } from "@/server/env";

// The address for apps that read a creator's posts (MCP). Reading is all they can do: see core/apps/tools.ts.
// Never log the question or the answer: they hold captions.

/** The permission is over. The app then asks the creator to connect it again. */
const askAgain = () =>
  Response.json(
    { jsonrpc: "2.0", error: { code: -32000, message: "The creator removed this connection." }, id: null },
    {
      status: 401,
      headers: {
        "WWW-Authenticate": `Bearer error="invalid_token", scope="${READ_SCOPE}", resource_metadata="${new URL("/.well-known/oauth-protected-resource/api/mcp", env().APP_URL)}"`,
      },
    },
  );

export async function POST(request: Request): Promise<Response> {
  if (!appsPossible()) return problem(404, "notFound");
  // An app has no reason to call from the page of another website.
  const origin = request.headers.get("origin");
  if (origin !== null && origin !== new URL(env().APP_URL).origin) return problem(403, "notAllowed");

  const answer = requireMcpAuth(
    auth(),
    async (allowed, claims) => {
      const { sub, azp } = claims;
      if (typeof sub !== "string" || typeof azp !== "string") return askAgain();
      const tooMany = await refuseTooMany("apps", sub);
      if (tooMany) return tooMany;
      const workspaceId = await workspaceForApp(sub, azp);
      return workspaceId ? answerApp(allowed, workspaceId) : askAgain();
    },
    { resource: appAddress(), requiredScopes: [READ_SCOPE] },
  );
  return answer(request);
}
