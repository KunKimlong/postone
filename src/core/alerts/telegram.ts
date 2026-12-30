import "server-only";

import { env } from "@/server/env";
import { log } from "@/server/log";

/** A message to Long. Only names, platforms, times and reasons, never the content of a post. */
export async function tellLong(text: string): Promise<boolean> {
  const { TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID } = env();
  if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_CHAT_ID) return false;
  try {
    const res = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: TELEGRAM_CHAT_ID, text: text.slice(0, 4_000) }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) log.warn({ status: res.status }, "telegram alert refused");
    return res.ok;
  } catch {
    // The error can hold the address, and the address holds the bot token.
    log.warn("telegram alert not sent");
    return false;
  }
}
