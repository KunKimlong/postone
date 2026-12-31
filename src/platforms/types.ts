// What a platform allows. These rules don't depend on how we reach the platform (the connector).

export type Platform = "facebook" | "tiktok" | "youtube" | "telegram";
export type PostKind = "video" | "photo" | "text";

export const PLATFORMS: Platform[] = ["tiktok", "youtube", "facebook", "telegram"];

export const PLATFORM_NAMES: Record<Platform, string> = {
  tiktok: "TikTok",
  youtube: "YouTube",
  facebook: "Facebook Page",
  telegram: "Telegram",
};

/** What the browser read from the files, and the server checked where it can. */
export type MediaInfo = {
  count: number; // number of files: photos, 1 for a video, 0 for text
  largestBytes: number;
  video?: { width: number; height: number; seconds: number };
};

/** What a connected account allows right now. Only TikTok has any. */
export type PostingOptions = {
  tiktok?: {
    nickname?: string; // the newest name, so the creator sees which account it is
    privacyOptions: string[];
    maxVideoSeconds?: number;
    commentsOff: boolean;
    duetOff: boolean;
    stitchOff: boolean;
    onlyPrivate?: boolean; // TikTok hasn't approved PostOne yet
  };
};

export type TikTokOptions = {
  privacy: string; // one of the account's choices; nothing is chosen at first
  allowComments: boolean;
  allowDuet: boolean;
  allowStitch: boolean;
  promotes: boolean; // the switch above the next two: at least one of them must then be chosen
  paidPromotion: boolean; // for another brand
  ownBrand: boolean; // for the creator's own business
};
export type YouTubeOptions = {
  title: string;
  privacy: "public" | "unlisted" | "private" | "";
  paidPromotion: boolean | null; // null: not answered yet
  madeForKids: boolean | null; // a legal statement only the creator can make
};
export type NoOptions = Record<string, never>;

export type TargetOptions = {
  facebook: NoOptions; // each Page is its own account
  tiktok: TikTokOptions;
  youtube: YouTubeOptions;
  telegram: NoOptions;
};

export type Target = { [P in Platform]: { platform: P; options: TargetOptions[P] } }[Platform];

/** A key in messages/*.json under "problems", so every rule can be shown in Khmer and English. */
export type Problem = { key: string; values?: Record<string, string | number> };

export interface PlatformRules<P extends Platform> {
  platform: P;
  /** Posts in 24 hours that the platform allows for one account. Null: no known limit. */
  dailyLimit: number | null;
  /** Why this kind of post can't go here, or null if it can. */
  unsupported(kind: PostKind): Problem | null;
  captionLimit(kind: PostKind): number;
  /** How much of captionLimit the caption uses. YouTube counts bytes, the others count characters. */
  captionSize(caption: string): number;
  check(input: {
    kind: PostKind;
    caption: string;
    media: MediaInfo;
    options: TargetOptions[P];
    account: PostingOptions;
  }): Problem[];
}

export function problems(list: (Problem | string | false | null | undefined)[]): Problem[] {
  return list.flatMap((p) => (!p ? [] : typeof p === "string" ? [{ key: p }] : [p]));
}
