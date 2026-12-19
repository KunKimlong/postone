import { problems, type PlatformRules, type PostKind } from "./types";

export const TIKTOK_PRIVACY_NAMES: Record<string, string> = {
  PUBLIC_TO_EVERYONE: "Everyone",
  MUTUAL_FOLLOW_FRIENDS: "Friends",
  FOLLOWER_OF_CREATOR: "Followers",
  SELF_ONLY: "Only me",
};

// TikTok counts an emoji as 2. JavaScript string length does the same for most emoji.
const limit = (kind: PostKind) => (kind === "photo" ? 4_000 : 2_200);

export const tiktokRules: PlatformRules<"tiktok"> = {
  platform: "tiktok",
  unsupported: (kind) => (kind === "text" ? "TikTok needs a video or photos." : null),
  captionLimit: limit,
  check({ kind, caption, media, options, account }) {
    const max = account.tiktokMaxVideoSeconds;
    return problems([
      kind === "text" && "TikTok needs a video or photos.",
      // Nothing is chosen at first, and nothing is sent without a choice (Architecture, section 4).
      !options.privacy && "Choose who can see it on TikTok.",
      options.privacy &&
        account.tiktokPrivacyOptions &&
        !account.tiktokPrivacyOptions.includes(options.privacy) &&
        "This TikTok account doesn't allow that choice. Choose again.",
      caption.length > limit(kind) && `The caption is longer than TikTok allows (${limit(kind).toLocaleString("en")}).`,
      kind === "photo" && media.count > 35 && "TikTok takes at most 35 photos.",
      kind === "video" &&
        media.video &&
        media.video.seconds < 3 &&
        "TikTok videos must be at least 3 seconds.",
      kind === "video" &&
        media.video &&
        max !== undefined &&
        max > 0 &&
        media.video.seconds > max &&
        `This TikTok account takes videos up to ${Math.floor(max / 60)} min ${max % 60} s.`,
    ]);
  },
};
