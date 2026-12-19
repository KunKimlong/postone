// What a platform allows. These rules don't depend on how we reach the platform (the connector).

export type Platform = "facebook" | "tiktok" | "telegram";
export type PostKind = "video" | "photo" | "text";

export const PLATFORMS: Platform[] = ["facebook", "tiktok", "telegram"];

export const PLATFORM_NAMES: Record<Platform, string> = {
  facebook: "Facebook Page",
  tiktok: "TikTok",
  telegram: "Telegram",
};

/** What the browser read from the file before sending it. */
export type MediaInfo = {
  count: number; // number of files (photos), 1 for a video, 0 for text
  largestBytes: number;
  video?: { width: number; height: number; seconds: number };
};

/** What we know about the connected account, for example TikTok's privacy choices. */
export type AccountInfo = {
  facebookPageIds?: string[];
  tiktokPrivacyOptions?: string[];
  tiktokMaxVideoSeconds?: number;
};

export type FacebookOptions = { pageId: string };
export type TikTokOptions = {
  privacy: string; // must be one of the account's choices; nothing is chosen at first
  allowComments: boolean;
  allowDuet: boolean;
  allowStitch: boolean;
};
export type TelegramOptions = Record<string, never>;

export type TargetOptions = {
  facebook: FacebookOptions;
  tiktok: TikTokOptions;
  telegram: TelegramOptions;
};

export type Target = { [P in Platform]: { platform: P; options: TargetOptions[P] } }[Platform];

export type RuleCheck = { ok: true } | { ok: false; problems: string[] };

export interface PlatformRules<P extends Platform> {
  platform: P;
  /** Why this kind of post can't go here, or null if it can. */
  unsupported(kind: PostKind): string | null;
  captionLimit(kind: PostKind): number;
  check(input: {
    kind: PostKind;
    caption: string;
    media: MediaInfo;
    options: TargetOptions[P];
    account: AccountInfo;
  }): RuleCheck;
}

export function problems(list: (string | false | null | undefined)[]): RuleCheck {
  // `a && "message"` gives "" when `a` is an empty string, so empty text is not a problem.
  const found = list.filter((p): p is string => typeof p === "string" && p !== "");
  return found.length ? { ok: false, problems: found } : { ok: true };
}
