import { describe, expect, it } from "vitest";
import { checkTarget, facebookVideoType, RULES, type AccountInfo, type MediaInfo } from "@/platforms";

const account: AccountInfo = {
  facebookPageIds: ["1001"],
  tiktokPrivacyOptions: ["FOLLOWER_OF_CREATOR", "SELF_ONLY"],
  tiktokMaxVideoSeconds: 600,
};
const video: MediaInfo = { count: 1, largestBytes: 10_000_000, video: { width: 1080, height: 1920, seconds: 30 } };
const tiktok = (privacy: string) => ({
  platform: "tiktok" as const,
  options: { privacy, allowComments: false, allowDuet: false, allowStitch: false },
});

describe("TikTok", () => {
  it("sends nothing without a privacy choice", () => {
    const r = checkTarget(tiktok(""), { kind: "video", caption: "hi", media: video, account });
    expect(r).toEqual({ ok: false, problems: ["Choose who can see it on TikTok."] });
  });

  it("refuses a privacy choice the account doesn't allow", () => {
    const r = checkTarget(tiktok("PUBLIC_TO_EVERYONE"), { kind: "video", caption: "hi", media: video, account });
    expect(r.ok).toBe(false);
  });

  it("accepts an allowed choice", () => {
    expect(checkTarget(tiktok("SELF_ONLY"), { kind: "video", caption: "hi", media: video, account })).toEqual({
      ok: true,
    });
  });

  it("takes no text posts", () => {
    expect(RULES.tiktok.unsupported("text")).not.toBeNull();
  });

  it("refuses a video longer than the account allows", () => {
    const long = { ...video, video: { width: 1080, height: 1920, seconds: 601 } };
    expect(checkTarget(tiktok("SELF_ONLY"), { kind: "video", caption: "", media: long, account }).ok).toBe(false);
  });
});

describe("Facebook", () => {
  it("needs a Page", () => {
    const r = checkTarget(
      { platform: "facebook", options: { pageId: "" } },
      { kind: "text", caption: "hi", media: { count: 0, largestBytes: 0 }, account },
    );
    expect(r).toEqual({ ok: false, problems: ["Choose a Facebook Page."] });
  });

  it("refuses photos over 4 MB", () => {
    const r = checkTarget(
      { platform: "facebook", options: { pageId: "1001" } },
      { kind: "photo", caption: "", media: { count: 1, largestBytes: 5 * 1024 * 1024 }, account },
    );
    expect(r.ok).toBe(false);
  });

  it("makes a Reel only from a vertical 3–90 s video of at least 540×960", () => {
    expect(facebookVideoType({ width: 1080, height: 1920, seconds: 30 })).toBe("REELS");
    expect(facebookVideoType({ width: 1080, height: 1920, seconds: 91 })).toBe("VIDEO");
    expect(facebookVideoType({ width: 1920, height: 1080, seconds: 30 })).toBe("VIDEO");
    expect(facebookVideoType({ width: 360, height: 640, seconds: 30 })).toBe("VIDEO");
  });
});

describe("Telegram", () => {
  it("allows 1,024 characters under a photo or video, 4,096 in a text message", () => {
    const tg = { platform: "telegram" as const, options: {} };
    const photo: MediaInfo = { count: 1, largestBytes: 1000 };
    expect(checkTarget(tg, { kind: "photo", caption: "a".repeat(1024), media: photo, account }).ok).toBe(true);
    expect(checkTarget(tg, { kind: "photo", caption: "a".repeat(1025), media: photo, account }).ok).toBe(false);
    expect(
      checkTarget(tg, { kind: "text", caption: "a".repeat(4096), media: { count: 0, largestBytes: 0 }, account }).ok,
    ).toBe(true);
  });

  it("counts Khmer text by characters", () => {
    const khmer = "ក".repeat(1024);
    const tg = { platform: "telegram" as const, options: {} };
    expect(checkTarget(tg, { kind: "video", caption: khmer, media: video, account }).ok).toBe(true);
  });
});
