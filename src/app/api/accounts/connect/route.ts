import { z } from "zod";
import { CONNECT_MINUTES, startConnect } from "@/core/accounts/accounts";
import { creatorRoute, readJson } from "@/core/http";
import { PLATFORMS } from "@/platforms";

export const POST = creatorRoute(async ({ request, creator }) => {
  const { platform } = await readJson(request, z.object({ platform: z.enum(PLATFORMS) }));
  const { url, ticket } = startConnect(creator.workspace, platform);
  const secure = process.env.APP_URL?.startsWith("https:") ? "; Secure" : "";
  // Lax: the browser sends it when TikTok's page comes back to us.
  const cookie = `connect=${ticket}; Path=/api/connect; Max-Age=${CONNECT_MINUTES * 60}; HttpOnly; SameSite=Lax${secure}`;
  return Response.json({ url }, { headers: { "Set-Cookie": cookie } });
}, "connect");
