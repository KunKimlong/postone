import type { MediaInfo } from "@/platforms";

export type VideoInfo = NonNullable<MediaInfo["video"]>;

/** Length and shape, read by the browser. Null if it can't read this video. */
export function readVideo(url: string): Promise<VideoInfo | null> {
  return new Promise((resolve) => {
    const el = document.createElement("video");
    el.preload = "metadata";
    el.muted = true;
    const done = (info: VideoInfo | null) => {
      el.onloadedmetadata = el.onerror = null;
      el.removeAttribute("src"); // closes the video, so it doesn't stay in the memory
      el.load();
      resolve(info);
    };
    el.onloadedmetadata = () => {
      const { videoWidth: width, videoHeight: height, duration: seconds } = el;
      done(width > 0 && height > 0 && Number.isFinite(seconds) && seconds > 0 ? { width, height, seconds } : null);
    };
    el.onerror = () => done(null);
    el.src = url;
  });
}

/** Some phones give no type for a video, so the name decides. */
export function videoType(file: File): string {
  if (file.type.startsWith("video/")) return file.type;
  const ending = file.name.split(".").pop()?.toLowerCase();
  return ending === "mov" ? "video/quicktime" : ending === "webm" ? "video/webm" : "video/mp4";
}
