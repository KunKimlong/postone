import { problems, type PlatformRules, type PostKind } from "./types";

// Telegram: a message can have 4,096 characters, a caption under a photo or video only 1,024.
const limit = (kind: PostKind) => (kind === "text" ? 4_096 : 1_024);

export const telegramRules: PlatformRules<"telegram"> = {
  platform: "telegram",
  unsupported: () => null,
  captionLimit: limit,
  check({ kind, caption, media }) {
    return problems([
      caption.length > limit(kind) &&
        `The text is longer than Telegram allows here (${limit(kind).toLocaleString("en")} characters).`,
      kind === "text" && caption.trim() === "" && "Write the text of the message.",
      kind === "photo" && media.count > 10 && "Telegram takes at most 10 photos in one album.",
    ]);
  },
};
