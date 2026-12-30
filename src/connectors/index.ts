import "server-only";

import { PLATFORMS, type Platform } from "@/platforms";
import { facebookConnector } from "./facebook";
import { fakeConnector } from "./fake";
import { telegramConnector } from "./telegram";
import { tiktokConnector } from "./tiktok";
import type { PublisherConnector } from "./types";
import { youtubeConnector } from "./youtube";

export * from "./types";

/** Test mode: the fake connector, nothing is really posted. */
export const isTestMode = () => process.env.POSTONE_CONNECTOR === "fake";

const DIRECT: Record<Platform, PublisherConnector> = {
  tiktok: tiktokConnector,
  youtube: youtubeConnector,
  facebook: facebookConnector,
  telegram: telegramConnector,
};
const of = (platform: Platform) => DIRECT[platform];

const directConnector: PublisherConnector = {
  platforms: () => PLATFORMS.filter((p) => DIRECT[p].platforms().includes(p)),
  sendLimitMs: Math.max(...Object.values(DIRECT).map((c) => c.sendLimitMs)),
  connectUrl: (platform, start) => of(platform).connectUrl(platform, start),
  finishConnect: async (platform, input) => of(platform).finishConnect(platform, input),
  connectBot: telegramConnector.connectBot,
  getOptions: async (account) => of(account.platform).getOptions(account),
  publish: async (request) => of(request.account.platform).publish(request),
  getResult: async (attempt, now) => of(attempt.account.platform).getResult(attempt, now),
  disconnect: async (account) => of(account.platform).disconnect(account),
};

/** The connector in use. */
export const connector: PublisherConnector = isTestMode() ? fakeConnector : directConnector;
