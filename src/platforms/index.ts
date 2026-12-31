import { facebookRules } from "./facebook";
import { telegramRules } from "./telegram";
import { tiktokRules } from "./tiktok";
import { youtubeRules } from "./youtube";
import type { MediaInfo, Platform, PlatformRules, PostingOptions, PostKind, Problem, Target } from "./types";

export * from "./types";
export { facebookVideoType } from "./facebook";
export { TIKTOK_PRIVACY, tiktokPromoMissing } from "./tiktok";
export { isYouTubeShort, utf8Bytes } from "./youtube";

export const RULES: { [P in Platform]: PlatformRules<P> } = {
  facebook: facebookRules,
  tiktok: tiktokRules,
  youtube: youtubeRules,
  telegram: telegramRules,
};

export function checkTarget(
  target: Target,
  input: { kind: PostKind; caption: string; media: MediaInfo; account: PostingOptions },
): Problem[] {
  // The switch keeps each platform's options matched to its own rules.
  switch (target.platform) {
    case "facebook":
      return RULES.facebook.check({ ...input, options: target.options });
    case "tiktok":
      return RULES.tiktok.check({ ...input, options: target.options });
    case "youtube":
      return RULES.youtube.check({ ...input, options: target.options });
    case "telegram":
      return RULES.telegram.check({ ...input, options: target.options });
  }
}
