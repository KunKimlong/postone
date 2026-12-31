import { problems, type PlatformRules, type TikTokOptions } from "./types";

/** The privacy choices we have words for (messages: compose.tiktokPrivacy). */
export const TIKTOK_PRIVACY = ["PUBLIC_TO_EVERYONE", "MUTUAL_FOLLOW_FRIENDS", "FOLLOWER_OF_CREATOR", "SELF_ONLY"];

// TikTok counts an emoji as 2. JavaScript string length does the same for most emoji.
const LIMIT = 2_200;

/** The switch for advertising is on, but nothing under it is chosen. */
export const tiktokPromoMissing = (o: TikTokOptions) => o.promotes && !o.ownBrand && !o.paidPromotion;

export const tiktokRules: PlatformRules<"tiktok"> = {
  platform: "tiktok",
  dailyLimit: 15,
  // Photos: TikTok fetches them itself, only from a domain that we proved is ours. That comes later.
  unsupported: (kind) => (kind === "video" ? null : { key: "tiktokOnlyVideo" }),
  captionLimit: () => LIMIT,
  captionSize: (caption) => caption.length,
  check({ kind, caption, media, options, account }) {
    const allowed = account.tiktok;
    const max = allowed?.maxVideoSeconds;
    const seconds = kind === "video" ? media.video?.seconds : undefined;
    return problems([
      kind !== "video" && "tiktokOnlyVideo",
      // Nothing is chosen at first, and nothing is sent without a choice (Architecture, section 4).
      !options.privacy && "tiktokPrivacyMissing",
      options.privacy && allowed && !allowed.privacyOptions.includes(options.privacy) && "tiktokPrivacyNotAllowed",
      tiktokPromoMissing(options) && "tiktokPromoMissing",
      options.paidPromotion && options.privacy === "SELF_ONLY" && "tiktokPaidPrivate",
      caption.length > LIMIT && { key: "captionTooLong", values: { max: LIMIT } },
      kind === "video" && !media.video && "videoUnreadable",
      seconds !== undefined && seconds < 3 && "tiktokTooShort",
      seconds !== undefined &&
        max !== undefined &&
        max > 0 &&
        seconds > max && { key: "tiktokTooLong", values: { seconds: max } },
    ]);
  },
};
