import "server-only";

import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { PLATFORMS, type Platform } from "@/platforms";
import { ConnectorError, type ConnectedAccount, type PublishResult, type PublisherConnector } from "../types";

// For trying PostOne without posting anything (Architecture, section 12). Turn it on with POSTONE_CONNECTOR=fake.
// It keeps its state in small files, so the web app, the worker and a restarted worker see the same "platform".
//
// Words in the caption choose what happens:
//   #fail   refused by the platform          #busy   fails once, then works
//   #maybe  no answer, but it was posted     #lost   no answer, and it never arrived
//   #limit  daily limit reached              #expired  the account must be reconnected
//   #draft  lands in the TikTok app

export type FakePost = {
  key: string;
  platform: Platform;
  externalId: string;
  caption: string;
  at: number;
  calls: number;
};

const dir = () => path.resolve(/* turbopackIgnore: true */ process.env.FAKE_STORE_DIR || ".data/fake");
const file = (folder: string, name: string) => path.join(dir(), folder, `${name.replace(/[^\w-]/g, "_")}.json`);

function save(folder: string, name: string, value: unknown) {
  mkdirSync(path.join(dir(), folder), { recursive: true });
  const target = file(folder, name);
  const temp = `${target}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
  writeFileSync(temp, JSON.stringify(value));
  renameSync(temp, target); // never half a file, also when the worker is stopped now
}
function load<T>(folder: string, name: string): T | null {
  const target = file(folder, name);
  return existsSync(target) ? (JSON.parse(readFileSync(target, "utf8")) as T) : null;
}

/** Every post that "reached a platform". Two with the same caption and account would be a double post. */
export function fakePosts(): FakePost[] {
  const folder = path.join(dir(), "posts");
  if (!existsSync(folder)) return [];
  return readdirSync(folder)
    .filter((f) => f.endsWith(".json"))
    .map((f) => JSON.parse(readFileSync(path.join(folder, f), "utf8")) as FakePost);
}

const ACCOUNTS: Record<Platform, ConnectedAccount[]> = {
  tiktok: [{ externalId: "fake-tiktok", name: "Fake TikTok" }],
  youtube: [{ externalId: "fake-youtube", name: "Fake YouTube" }],
  facebook: [
    { externalId: "1001", name: "Fake Page 1" },
    { externalId: "1002", name: "Fake Page 2" },
  ],
  telegram: [{ externalId: "@testchannel", name: "Fake @testchannel" }],
};

export const fakeConnector: PublisherConnector = {
  platforms: () => PLATFORMS,
  sendLimitMs: Number(process.env.FAKE_SEND_LIMIT_MS || 30_000),

  // Skips the platform's page: it comes straight back with a code.
  connectUrl: (_platform, { state, redirectUri }) => `${redirectUri}?code=fake&state=${state}`,
  finishConnect: async (platform) => ACCOUNTS[platform],
  async connectBot({ token }) {
    if (token === "wrong") throw new ConnectorError({ group: "connection", reason: "reconnect", code: "bot_token" });
    return ACCOUNTS.telegram[0];
  },
  disconnect: async () => {},

  async getOptions({ platform }) {
    if (platform !== "tiktok") return {};
    return {
      tiktok: {
        nickname: "Fake TikTok",
        privacyOptions: ["PUBLIC_TO_EVERYONE", "MUTUAL_FOLLOW_FRIENDS", "FOLLOWER_OF_CREATOR", "SELF_ONLY"],
        maxVideoSeconds: 600,
        commentsOff: false,
        duetOff: false,
        stitchOff: false,
      },
    };
  },

  async publish(req) {
    const { attemptId: key, caption, account, target } = req;
    const { externalId } = account;
    // A repeated key gives the old answer and posts nothing new.
    const old = load<FakePost>("posts", key);
    if (old) {
      save("posts", key, { ...old, calls: old.calls + 1 });
      return { kind: "accepted" };
    }

    if (caption.includes("#limit")) {
      return { kind: "failed", group: "limit", reason: "daily_limit", code: "daily_cap_reached" };
    }
    if (caption.includes("#expired")) {
      return { kind: "failed", group: "connection", reason: "reconnect", code: "account_reauth_required" };
    }
    const seenKey = `${externalId}-${Buffer.from(caption).toString("hex").slice(0, 80)}`;
    if (caption.includes("#busy") && !load("seen", seenKey)) {
      save("seen", seenKey, true);
      return { kind: "failed", group: "temporary", reason: "platform_down", code: "platform_unavailable" };
    }
    if (caption.includes("#lost") && !load("seen", seenKey)) {
      save("seen", seenKey, true);
      return { kind: "unknown" };
    }

    // A slow platform: a worker that is stopped here leaves a post that did, or didn't, arrive.
    const slow = Number(process.env.FAKE_SEND_MS || 0);
    if (slow) await sleep(Math.random() * slow);
    await req.starts(key);
    save("posts", key, {
      key,
      platform: target.platform,
      externalId,
      caption,
      at: Date.now(),
      calls: 1,
    } satisfies FakePost);
    if (slow) await sleep(Math.random() * slow);
    return caption.includes("#maybe") ? { kind: "unknown" } : { kind: "accepted" };
  },

  async getResult({ attemptId, account: { platform } }): Promise<PublishResult> {
    const p = load<FakePost>("posts", attemptId);
    if (!p || p.platform !== platform) return { state: "not_found" };
    if (Date.now() - p.at < Number(process.env.FAKE_PUBLISH_MS || 4_000)) return { state: "publishing" };
    if (p.caption.includes("#fail")) {
      return { state: "failed", group: "content", reason: "content_rejected", code: "content_rejected" };
    }
    if (p.caption.includes("#draft") && platform === "tiktok") return { state: "in_tiktok_app" };
    // TikTok gives the link late.
    if (platform === "tiktok" && Date.now() - p.at < 60_000) return { state: "live" };
    return { state: "live", url: `https://example.com/fake/${platform}/${attemptId}` };
  },
};
