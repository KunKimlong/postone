import type { NextRequest } from "next/server";
import { ConnectorError } from "@/connectors";
import { getCreator } from "@/core/access/session";
import { finishConnect } from "@/core/accounts/accounts";
import { UserError } from "@/core/user-error";
import { PLATFORMS } from "@/platforms";
import { env } from "@/server/env";
import { countRequest } from "@/server/limits";
import { log } from "@/server/log";

/** The platform sends the creator back here. This address must be registered in PostOne's app at the platform. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ platform: string }> }) {
  const go = (path: string) =>
    new Response(null, {
      status: 303,
      headers: {
        Location: new URL(path, env().APP_URL).toString(),
        "Set-Cookie": "connect=; Path=/api/connect; Max-Age=0; HttpOnly; SameSite=Lax", // used once
      },
    });
  const name = (await params).platform;
  const platform = PLATFORMS.find((p) => p === name);
  if (!platform) return new Response(null, { status: 404 });
  const creator = await getCreator();
  if (!creator) return go("/login");
  try {
    if (!(await countRequest("connect", creator.userId)).allowed) throw new UserError(429, "tooManyRequests");
    const query = request.nextUrl.searchParams;
    await finishConnect(creator.workspace, platform, {
      code: query.get("code"),
      state: query.get("state"),
      ticket: request.cookies.get("connect")?.value,
    });
    return go("/app/accounts?connected=1");
  } catch (e) {
    if (e instanceof UserError) return go(`/app/accounts?problem=${e.key}`);
    const failure = e instanceof ConnectorError ? e.failure : undefined;
    log.error({ platform, code: failure?.code, error: e instanceof Error ? e.name : "" }, "connecting failed");
    return go(`/app/accounts?problem=${failure ? "partnerDown" : "serverError"}`);
  }
}
