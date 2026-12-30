import { problems, type PlatformRules, type PostKind } from "./types";

// Telegram: a message can have 4,096 characters, a caption under a photo or video only 1,024.
// A bot can upload photos of 10 MB and videos of 50 MB.
const PHOTO_MAX = 10_000_000;
const VIDEO_MAX = 50_000_000;
const limit = (kind: PostKind) => (kind === "text" ? 4_096 : 1_024);

export const telegramRules: PlatformRules<"telegram"> = {
  platform: "telegram",
  dailyLimit: null,
  unsupported: () => null,
  captionLimit: limit,
  captionSize: (caption) => caption.length,
  check({ kind, caption, media }) {
    return problems([
      caption.length > limit(kind) && { key: "captionTooLong", values: { max: limit(kind) } },
      kind === "text" && caption.trim() === "" && "textEmpty",
      kind === "photo" && media.largestBytes > PHOTO_MAX && { key: "telegramPhotoTooBig", values: { max: 10 } },
      kind === "video" && media.largestBytes > VIDEO_MAX && { key: "telegramVideoTooBig", values: { max: 50 } },
      kind === "photo" && media.count > 10 && { key: "tooManyPhotos", values: { max: 10 } },
    ]);
  },
};
