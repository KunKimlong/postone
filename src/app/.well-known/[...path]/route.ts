import { auth } from "@/server/auth";

// An app reads here how its user can log in to PostOne and which permission exists. Nothing in it is secret.

export async function GET(request: Request) {
  const known = /^\/\.well-known\/oauth-(protected-resource|authorization-server)(\/|$)/;
  if (!known.test(new URL(request.url).pathname)) return new Response(null, { status: 404 });
  return auth().handler(request);
}
