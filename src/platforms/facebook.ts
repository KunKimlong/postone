import { problems, type MediaInfo, type PlatformRules } from "./types";

const PHOTO_MAX_BYTES = 4 * 1024 * 1024;

/**
 * Vertical 9:16, 3–90 s and at least 540×960 is a Reel. Anything else is a normal video.
 * See Architecture, section 4 (Facebook Pages).
 */
export function facebookVideoType(video: NonNullable<MediaInfo["video"]>): "REELS" | "VIDEO" {
  const { width, height, seconds } = video;
  const ratio = width / height;
  const isVertical916 = Math.abs(ratio - 9 / 16) < 0.02;
  return isVertical916 && seconds >= 3 && seconds <= 90 && width >= 540 && height >= 960 ? "REELS" : "VIDEO";
}

export const facebookRules: PlatformRules<"facebook"> = {
  platform: "facebook",
  unsupported: () => null,
  captionLimit: () => 63_206,
  check({ kind, caption, media, options, account }) {
    return problems([
      !options.pageId && "Choose a Facebook Page.",
      options.pageId &&
        account.facebookPageIds &&
        !account.facebookPageIds.includes(options.pageId) &&
        "This Page is not connected.",
      caption.length > 63_206 && "The text is longer than Facebook allows (63,206 characters).",
      kind === "text" && caption.trim() === "" && "Write the text of the post.",
      kind === "photo" && media.largestBytes > PHOTO_MAX_BYTES && "Facebook takes photos up to 4 MB each.",
      kind === "video" && !media.video && "The video could not be read. Choose it again.",
    ]);
  },
};
