import { z } from "zod";
import { connectTelegram } from "@/core/accounts/accounts";
import { creatorRoute, readJson } from "@/core/http";

const text = z.string().trim().min(1).max(200);

/** Telegram has no log in page: the creator gives the token of their own bot, and where it may post. */
export const POST = creatorRoute(async ({ request, creator }) => {
  await connectTelegram(creator.workspace, await readJson(request, z.object({ token: text, chat: text })));
}, "connect");
