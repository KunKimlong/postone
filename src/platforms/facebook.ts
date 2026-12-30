import { problems, type MediaInfo, type PlatformRules } from "./types";

const PHOTO_MAX_BYTES = 4 * 1024 * 1024;
const TEXT_MAX = 63_206;

/**
 * Vertical 9:16, 3–90 s and at least 540×960 is a Reel. Anything else is a normal video.
 * See Architecture, section 4 (Facebook Pages).
 */
export function facebookVideoType(video: NonNullable<MediaInfo["video"]>): "REELS" | "VIDEO" {
  const { width, height, seconds } = video;
  const isVertical916 = Math.abs(width / height - 9 / 16) < 0.02;
  return isVertical916 && seconds >= 3 && seconds <= 90 && width >= 540 && height >= 960 ? "REELS" : "VIDEO";
}

export const facebookRules: PlatformRules<"facebook"> = {
  platform: "facebook",
  dailyLimit: 25,
  unsupported: () => null,
  captionLimit: () => TEXT_MAX,
  captionSize: (caption) => caption.length,
  check({ kind, caption, media }) {
    return problems([
      caption.length > TEXT_MAX && { key: "captionTooLong", values: { max: TEXT_MAX } },
      kind === "text" && caption.trim() === "" && "textEmpty",
      kind === "photo" && media.largestBytes > PHOTO_MAX_BYTES && "photoTooBig",
      kind === "video" && !media.video && "videoUnreadable",
      kind === "video" && media.video && media.video.seconds > 4 * 3600 && "videoTooLongFacebook",
    ]);
  },
};
