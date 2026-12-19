import { facebookRules } from "./facebook";
import { telegramRules } from "./telegram";
import { tiktokRules } from "./tiktok";
import type { AccountInfo, MediaInfo, Platform, PlatformRules, PostKind, RuleCheck, Target } from "./types";

export * from "./types";
export { facebookVideoType } from "./facebook";
export { TIKTOK_PRIVACY_NAMES } from "./tiktok";

export const RULES: { [P in Platform]: PlatformRules<P> } = {
  facebook: facebookRules,
  tiktok: tiktokRules,
  telegram: telegramRules,
};

export function checkTarget(
  target: Target,
  input: { kind: PostKind; caption: string; media: MediaInfo; account: AccountInfo },
): RuleCheck {
  // The switch keeps each platform's options matched to its own rules.
  switch (target.platform) {
    case "facebook":
      return RULES.facebook.check({ ...input, options: target.options });
    case "tiktok":
      return RULES.tiktok.check({ ...input, options: target.options });
    case "telegram":
      return RULES.telegram.check({ ...input, options: target.options });
  }
}
