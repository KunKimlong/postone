import "server-only";

import { z } from "zod";
import { connector } from "@/connectors";

export function accountsConfigured() {
  return connector.isConfigured();
}

/** Test mode: the fake connector, nothing is really posted. */
export function isTestMode() {
  return process.env.POSTONE_CONNECTOR === "fake";
}

export function getAccounts() {
  return connector.getAccounts();
}

/** Facebook and TikTok connect on Upload-Post's page. Telegram uses its own form. */
export function startConnect(returnUrl: string) {
  return connector.startConnect(["facebook", "tiktok"], returnUrl);
}

export const telegramSchema = z.object({
  botToken: z
    .string()
    .trim()
    .regex(/^\d+:[A-Za-z0-9_-]{30,}$/, "This doesn't look like a bot token from @BotFather."),
  chatId: z
    .string()
    .trim()
    .regex(/^(@[A-Za-z0-9_]{5,}|-?\d+)$/, "Use @channelname for a public channel, or a number like -1001234567890."),
  name: z.string().trim().max(100).optional(),
});

export function connectTelegram(input: z.infer<typeof telegramSchema>) {
  return connector.connectTelegram(input);
}
