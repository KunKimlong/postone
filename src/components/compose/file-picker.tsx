"use client";

import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import { CircleCheck, ImagePlus, LoaderCircle, Video, X } from "lucide-react";
import { cn } from "cn";
import { buttonVariants } from "@/components/ui/button";
import { ProblemList } from "@/components/problems";
import type { useFiles } from "./use-files";

type Files = ReturnType<typeof useFiles>;

type PickProps = {
  label: string;
  hint?: string;
  icon: React.ReactNode;
  accept: string;
  multiple?: boolean;
  /** A small button, when there is a file already. */
  small?: boolean;
  onFiles: (files: File[]) => void;
};

/** A real file input under the label, so a keyboard and a screen reader can use it. A file can also be dropped here. */
function Pick({ label, hint, icon, accept, multiple, small, onFiles }: PickProps) {
  const id = useId();
  const [over, setOver] = useState(false);
  const take = (list: FileList | null) => {
    const chosen = [...(list ?? [])];
    if (chosen.length) onFiles(multiple ? chosen : chosen.slice(0, 1));
  };
  return (
    <div className={cn(small && "self-start")}>
      <input
        id={id}
        type="file"
        accept={accept}
        multiple={multiple}
        className="peer sr-only"
        onChange={(e) => {
          take(e.target.files);
          e.target.value = ""; // choosing the same file again works too
        }}
      />
      <label
        htmlFor={id}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          take(e.dataTransfer.files);
        }}
        className={cn(
          "peer-focus-visible:ring-ring cursor-pointer peer-focus-visible:ring-3",
          small
            ? cn(
                buttonVariants({ variant: "outline" }),
                "h-auto min-h-11 gap-2 px-4 py-2 text-[15px] font-bold whitespace-normal",
              )
            : "border-input hover:border-primary hover:bg-secondary flex min-h-48 flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed p-6 text-center",
          over && "border-primary bg-secondary",
        )}
      >
        {small ? (
          icon
        ) : (
          <span className="bg-secondary text-secondary-foreground grid size-14 place-items-center rounded-full [&_svg]:size-7">
            {icon}
          </span>
        )}
        <span className="text-base font-bold">{label}</span>
        {hint && !small && <span className="text-muted-foreground -mt-2 text-sm">{hint}</span>}
      </label>
    </div>
  );
}

export function FilePicker({ kind, files: state }: { kind: "video" | "photo"; files: Files }) {
  const t = useTranslations("compose");
  const files = state.files.filter((f) => f.kind === kind);
  const failed = files.flatMap((f) => (f.problem ? [f.problem] : []));
  const total = files.reduce((sum, f) => sum + f.bytes, 0);
  const sent = files.reduce((sum, f) => sum + (f.state === "done" ? f.bytes : f.sent), 0);
  const preparing = files.some((f) => f.state === "preparing");
  const sending = files.some((f) => f.state === "sending");
  // 100% only when it is really finished.
  const percent = total ? Math.min(99, Math.floor((sent / total) * 100)) : 0;
  const video = files[0]?.video;

  return (
    <div className="flex flex-col gap-3">
      {kind === "video" && files[0] && (
        <div className="flex flex-col gap-2">
          <video
            key={files[0].key}
            src={files[0].preview}
            controls
            playsInline
            preload="metadata"
            aria-label={t("video")}
            className="max-h-72 w-full rounded-lg bg-black"
          />
          {video && (
            <p className="text-muted-foreground text-sm">
              {t("videoInfo", {
                time: clock(video.seconds),
                width: String(video.width),
                height: String(video.height),
                size: String(Math.max(1, Math.round(files[0].bytes / 1024 / 1024))),
              })}
            </p>
          )}
        </div>
      )}
      {kind === "photo" && files.length > 0 && (
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5">
          {files.map((f, i) => (
            <li key={f.key} className="bg-muted relative aspect-square overflow-hidden rounded-lg">
              {f.preview ? (
                // eslint-disable-next-line @next/next/no-img-element -- a file on the phone, not on our server
                <img src={f.preview} alt={t("photoNumber", { number: i + 1 })} className="size-full object-cover" />
              ) : (
                <LoaderCircle
                  className="text-muted-foreground absolute inset-0 m-auto size-6 animate-spin motion-reduce:animate-none"
                  aria-hidden="true"
                />
              )}
              <button
                type="button"
                onClick={() => state.remove(f.key)}
                aria-label={t("removePhoto", { number: i + 1 })}
                className="focus-visible:ring-ring absolute top-0 right-0 grid size-11 place-items-center rounded-lg outline-none focus-visible:ring-3"
              >
                <span className="bg-foreground/80 text-card grid size-7 place-items-center rounded-full">
                  <X className="size-4" aria-hidden="true" />
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {preparing && <p className="text-muted-foreground text-[15px]">{t("preparing")}</p>}
      {sending && (
        <div className="flex flex-col gap-1.5">
          <p className="text-[15px] font-semibold">{t("uploading", { percent })}</p>
          <progress
            value={percent}
            max={100}
            aria-label={t("uploading", { percent })}
            className="[&::-moz-progress-bar]:bg-primary [&::-webkit-progress-bar]:bg-secondary [&::-webkit-progress-value]:bg-primary bg-secondary h-2 w-full appearance-none overflow-hidden rounded-full"
          />
          <p className="text-muted-foreground text-sm">{t("uploadingHint")}</p>
        </div>
      )}
      <p role="status" className="text-live flex items-center gap-1.5 text-[15px] font-semibold empty:hidden">
        {files.length > 0 && files.every((f) => f.state === "done") && (
          <>
            <CircleCheck className="size-[18px]" aria-hidden="true" />
            {t("uploaded")}
          </>
        )}
      </p>
      <div role="alert" className="empty:hidden">
        <ProblemList problems={[...state.problems, ...failed]} />
      </div>

      {kind === "video" ? (
        <Pick
          label={t(files.length ? "changeVideo" : "chooseVideo")}
          hint={t("tooBigHint")}
          icon={<Video className="size-5" aria-hidden="true" />}
          accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm"
          small={files.length > 0}
          onFiles={([file]) => void state.chooseVideo(file)}
        />
      ) : (
        <Pick
          label={t(files.length ? "addPhotos" : "choosePhotos")}
          icon={<ImagePlus className="size-5" aria-hidden="true" />}
          accept="image/*"
          multiple
          small={files.length > 0}
          onFiles={(chosen) => void state.choosePhotos(chosen)}
        />
      )}
    </div>
  );
}

function clock(seconds: number): string {
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
