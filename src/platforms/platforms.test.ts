import { describe, expect, it } from "vitest";
import {
  checkTarget,
  facebookVideoType,
  isYouTubeShort,
  RULES,
  type MediaInfo,
  type PostingOptions,
  type TikTokOptions,
  type YouTubeOptions,
} from "@/platforms";

const account: PostingOptions = {
  tiktok: {
    privacyOptions: ["FOLLOWER_OF_CREATOR", "SELF_ONLY"],
    maxVideoSeconds: 600,
    commentsOff: false,
    duetOff: false,
    stitchOff: false,
  },
};
const video: MediaInfo = { count: 1, largestBytes: 10_000_000, video: { width: 1080, height: 1920, seconds: 30 } };
const keys = (list: { key: string }[]) => list.map((p) => p.key);

const tiktok = (privacy: string, more: Partial<TikTokOptions> = {}) => ({
  platform: "tiktok" as const,
  options: {
    privacy,
    allowComments: false,
    allowDuet: false,
    allowStitch: false,
    promotes: false,
    paidPromotion: false,
    ownBrand: false,
    ...more,
  },
});
const youtube = (more: Partial<YouTubeOptions> = {}) => ({
  platform: "youtube" as const,
  options: { title: "ចំណងជើង", privacy: "public" as const, paidPromotion: false, madeForKids: false, ...more },
});
const input = (caption = "hi", media = video) => ({ kind: "video" as const, caption, media, account });

describe("TikTok", () => {
  it("sends nothing without a privacy choice", () => {
    expect(keys(checkTarget(tiktok(""), input()))).toEqual(["tiktokPrivacyMissing"]);
  });

  it("refuses a privacy choice the account doesn't allow", () => {
    expect(keys(checkTarget(tiktok("PUBLIC_TO_EVERYONE"), input()))).toEqual(["tiktokPrivacyNotAllowed"]);
  });

  it("accepts an allowed choice", () => {
    expect(checkTarget(tiktok("SELF_ONLY"), input())).toEqual([]);
  });

  it("refuses paid promotion that only the creator can see", () => {
    expect(keys(checkTarget(tiktok("SELF_ONLY", { paidPromotion: true }), input()))).toEqual(["tiktokPaidPrivate"]);
  });

  it("asks what is promoted once the switch is on", () => {
    expect(keys(checkTarget(tiktok("SELF_ONLY", { promotes: true }), input()))).toEqual(["tiktokPromoMissing"]);
    expect(checkTarget(tiktok("SELF_ONLY", { promotes: true, ownBrand: true }), input())).toEqual([]);
    expect(checkTarget(tiktok("FOLLOWER_OF_CREATOR", { promotes: true, paidPromotion: true }), input())).toEqual([]);
  });

  it("takes only videos for now", () => {
    expect(RULES.tiktok.unsupported("text")).not.toBeNull();
    expect(RULES.tiktok.unsupported("photo")).not.toBeNull();
  });

  it("refuses a video longer than the account allows, or shorter than 3 seconds", () => {
    const of = (seconds: number) => ({ ...video, video: { width: 1080, height: 1920, seconds } });
    expect(keys(checkTarget(tiktok("SELF_ONLY"), input("", of(601))))).toEqual(["tiktokTooLong"]);
    expect(keys(checkTarget(tiktok("SELF_ONLY"), input("", of(2))))).toEqual(["tiktokTooShort"]);
  });
});

describe("YouTube", () => {
  it("counts bytes: a Khmer description just under and just over 5,000 bytes", () => {
    const under = "ក".repeat(1666); // 4,998 bytes
    const over = "ក".repeat(1667); // 5,001 bytes
    expect(checkTarget(youtube(), input(under))).toEqual([]);
    expect(checkTarget(youtube(), input(over))).toEqual([
      { key: "youtubeDescriptionTooLong", values: { bytes: 5001, max: 5000 } },
    ]);
  });

  it("asks for everything only the creator can answer", () => {
    const empty = youtube({ title: " ", privacy: "", paidPromotion: null, madeForKids: null });
    expect(keys(checkTarget(empty, input()))).toEqual([
      "youtubeTitleMissing",
      "youtubePrivacyMissing",
      "youtubePaidMissing",
      "youtubeKidsMissing",
    ]);
  });

  it("allows a title of 100 characters, not 101, and no < or >", () => {
    expect(checkTarget(youtube({ title: "a".repeat(100) }), input())).toEqual([]);
    expect(keys(checkTarget(youtube({ title: "a".repeat(101) }), input()))).toEqual(["youtubeTitleTooLong"]);
    expect(keys(checkTarget(youtube(), input("a < b")))).toEqual(["youtubeAngleBrackets"]);
  });

  it("takes no photos", () => {
    expect(RULES.youtube.unsupported("photo")).not.toBeNull();
  });

  it("says when a video will be a Short", () => {
    expect(isYouTubeShort({ width: 1080, height: 1920, seconds: 180 })).toBe(true);
    expect(isYouTubeShort({ width: 1080, height: 1920, seconds: 181 })).toBe(false);
    expect(isYouTubeShort({ width: 1920, height: 1080, seconds: 30 })).toBe(false);
  });
});

describe("Facebook", () => {
  const page = { platform: "facebook" as const, options: {} };

  it("refuses photos over 4 MB", () => {
    const media = { count: 1, largestBytes: 5 * 1024 * 1024 };
    expect(keys(checkTarget(page, { kind: "photo", caption: "", media, account }))).toEqual(["photoTooBig"]);
  });

  it("makes a Reel only from a vertical 3–90 s video of at least 540×960", () => {
    expect(facebookVideoType({ width: 1080, height: 1920, seconds: 30 })).toBe("REELS");
    expect(facebookVideoType({ width: 1080, height: 1920, seconds: 91 })).toBe("VIDEO");
    expect(facebookVideoType({ width: 1920, height: 1080, seconds: 30 })).toBe("VIDEO");
    expect(facebookVideoType({ width: 360, height: 640, seconds: 30 })).toBe("VIDEO");
  });
});

describe("Telegram", () => {
  const tg = { platform: "telegram" as const, options: {} };

  it("allows 1,024 characters under a photo or video, 4,096 in a text message", () => {
    const photo: MediaInfo = { count: 1, largestBytes: 1000 };
    const none: MediaInfo = { count: 0, largestBytes: 0 };
    expect(checkTarget(tg, { kind: "photo", caption: "ក".repeat(1024), media: photo, account })).toEqual([]);
    expect(checkTarget(tg, { kind: "photo", caption: "ក".repeat(1025), media: photo, account })).toHaveLength(1);
    expect(checkTarget(tg, { kind: "text", caption: "a".repeat(4096), media: none, account })).toEqual([]);
  });

  it("refuses what a bot can't upload: photos over 10 MB and videos over 50 MB", () => {
    const of = (kind: "photo" | "video", largestBytes: number) =>
      keys(checkTarget(tg, { kind, caption: "", media: { ...video, largestBytes }, account }));
    expect([of("photo", 10_000_000), of("video", 50_000_000)]).toEqual([[], []]);
    expect(of("photo", 10_000_001)).toEqual(["telegramPhotoTooBig"]);
    expect(of("video", 50_000_001)).toEqual(["telegramVideoTooBig"]);
  });
});
