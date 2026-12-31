import { auth } from "@/server/auth";

/**
 * The log in for apps has many more addresses, for example to make clients or to change what they may read. PostOne
 * needs only these, so the others don't exist.
 */
const APP_PATHS = new Set(["oauth2/authorize", "oauth2/consent", "oauth2/token", "oauth2/revoke"]);

function handle(request: Request) {
  const path = new URL(request.url).pathname.replace(/^\/api\/auth\//, "");
  if (/oauth2|^admin/i.test(decodeURI(path)) && !APP_PATHS.has(path)) return new Response(null, { status: 404 });
  return auth().handler(request);
}

export const GET = handle;
export const POST = handle;
