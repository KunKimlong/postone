import { connection } from "next/server";
import { badRequest, partnerError, refuseOtherSites } from "@/core/http";
import { getPostResult, isPlatform } from "@/core/posts/publish";

/** The open screen asks this every 5 seconds while a post is publishing. */
export async function GET(request: Request) {
  await connection();
  const refused = refuseOtherSites(request);
  if (refused) return refused;

  const url = new URL(request.url);
  const attemptId = url.searchParams.get("attemptId") ?? "";
  const platform = url.searchParams.get("platform");
  if (!/^[0-9a-f-]{36}$/.test(attemptId) || !isPlatform(platform)) return badRequest("Unknown post.");

  try {
    return Response.json(await getPostResult(attemptId, platform));
  } catch (e) {
    return partnerError(e);
  }
}
