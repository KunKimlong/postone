import "server-only";

import type { Platform } from "@/platforms";
import type { PublishResult, PublisherConnector } from "../types";

// For trying PostOne without posting anything (Architecture, section 12).
// Turn it on with POSTONE_CONNECTOR=fake. A caption containing "#fail" fails, "#maybe" gives no clear answer.

type Sent = { platform: Platform; at: number; caption: string };
const store = globalThis as unknown as { __postoneFakeSent?: Map<string, Sent> };
const sent = (store.__postoneFakeSent ??= new Map<string, Sent>());

export const fakeConnector: PublisherConnector = {
  isConfigured: () => true,

  async getAccounts() {
    return {
      profileExists: true,
      accounts: [
        { platform: "facebook", name: "Fake Facebook account", needsReconnect: false, isTest: true },
        { platform: "tiktok", name: "Fake TikTok account", needsReconnect: false, isTest: true },
        { platform: "telegram", name: "Fake Telegram channel", needsReconnect: false, isTest: true },
      ],
      facebookPages: [
        { id: "1001", name: "Fake Page 1" },
        { id: "1002", name: "Fake Page 2" },
      ],
      tiktok: {
        privacyOptions: ["PUBLIC_TO_EVERYONE", "MUTUAL_FOLLOW_FRIENDS", "FOLLOWER_OF_CREATOR", "SELF_ONLY"],
        maxVideoSeconds: 600,
      },
    };
  },

  async startConnect(_platforms, returnUrl) {
    return { url: returnUrl };
  },

  async connectTelegram() {},

  async publish(req) {
    if (req.caption.includes("#maybe")) return { kind: "unknown" };
    sent.set(req.attemptId, { platform: req.target.platform, at: Date.now(), caption: req.caption });
    return { kind: "accepted" };
  },

  async getResult(attemptId, platform): Promise<PublishResult> {
    const s = sent.get(attemptId);
    if (!s || s.platform !== platform) return { state: "not_found" };
    if (Date.now() - s.at < 6_000) return { state: "publishing" };
    if (s.caption.includes("#fail"))
      return { state: "failed", reason: "The platform refused this post (fake).", code: "content_rejected" };
    // TikTok gives the link late, so show it without one.
    if (platform === "tiktok") return { state: "live" };
    return { state: "live", url: `https://example.com/fake/${platform}/${attemptId}` };
  },
};
