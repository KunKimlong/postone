import { problems, type MediaInfo, type PlatformRules } from "./types";

const TITLE_MAX = 100;
const DESCRIPTION_MAX_BYTES = 5_000;

/** One Khmer letter is 3 bytes, so YouTube's 5,000 bytes are only about 1,660 Khmer letters. */
export const utf8Bytes = (text: string) => new TextEncoder().encode(text).length;

/** YouTube decides by itself. This only says what will happen: up to 3 minutes, vertical or square. */
export function isYouTubeShort(video: NonNullable<MediaInfo["video"]>): boolean {
  return video.seconds <= 180 && video.height >= video.width;
}

export const youtubeRules: PlatformRules<"youtube"> = {
  platform: "youtube",
  dailyLimit: 30,
  unsupported: (kind) => (kind === "video" ? null : { key: "youtubeOnlyVideo" }),
  captionLimit: () => DESCRIPTION_MAX_BYTES,
  captionSize: utf8Bytes,
  check({ kind, caption, media, options }) {
    const title = options.title.trim();
    return problems([
      kind !== "video" && "youtubeOnlyVideo",
      title === "" && "youtubeTitleMissing",
      [...title].length > TITLE_MAX && { key: "youtubeTitleTooLong", values: { max: TITLE_MAX } },
      /[<>]/.test(title + caption) && "youtubeAngleBrackets",
      utf8Bytes(caption) > DESCRIPTION_MAX_BYTES && {
        key: "youtubeDescriptionTooLong",
        values: { bytes: utf8Bytes(caption), max: DESCRIPTION_MAX_BYTES },
      },
      !options.privacy && "youtubePrivacyMissing",
      options.paidPromotion === null && "youtubePaidMissing",
      options.madeForKids === null && "youtubeKidsMissing",
      kind === "video" && !media.video && "videoUnreadable",
    ]);
  },
};
