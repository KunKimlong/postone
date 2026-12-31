"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { problemOf } from "@/lib/api";
import { preparePhoto } from "@/lib/photos";
import { forgetUpload, uploadFile } from "@/lib/upload";
import { readVideo, videoType, type VideoInfo } from "@/lib/video";
import type { Problem } from "@/platforms";

// The files of a new post. Each one is uploaded as soon as it is chosen, while the creator writes the caption.

export const MAX_PHOTOS = 35;
const PHOTOS_AT_ONCE = 3;
/** Each new number draws the whole form again, so not more often than this. */
const PROGRESS_MS = 300;

export type ChosenFile = {
  key: string;
  kind: "video" | "photo";
  state: "preparing" | "sending" | "done" | "failed";
  /** Shown before the upload is finished. */
  preview: string;
  bytes: number;
  sent: number;
  video?: VideoInfo;
  mediaId?: string;
  problem?: Problem;
};

export function useFiles() {
  const [files, setFiles] = useState<ChosenFile[]>([]);
  const [problems, setProblems] = useState<Problem[]>([]);
  // What a removed file must stop and give back.
  const running = useRef(new Map<string, { stop: AbortController; preview: string; mediaId?: string }>());

  const change = useCallback((key: string, part: Partial<ChosenFile>) => {
    setFiles((all) => all.map((f) => (f.key === key ? { ...f, ...part } : f)));
  }, []);

  const drop = useCallback((key: string) => {
    const r = running.current.get(key);
    if (!r) return;
    running.current.delete(key);
    r.stop.abort();
    if (r.preview) URL.revokeObjectURL(r.preview);
    if (r.mediaId) forgetUpload(r.mediaId);
  }, []);

  const remove = useCallback(
    (key: string) => {
      drop(key);
      setFiles((all) => all.filter((f) => f.key !== key));
    },
    [drop],
  );

  const send = useCallback(
    async (key: string, blob: Blob, info: Parameters<typeof uploadFile>[1]) => {
      const r = running.current.get(key);
      if (!r) return;
      let shownAt = 0;
      try {
        const mediaId = await uploadFile(blob, info, {
          signal: r.stop.signal,
          onStart: (id) => {
            r.mediaId = id;
            if (r.stop.signal.aborted) forgetUpload(id); // taken out at that very moment
          },
          onProgress: (sent) => {
            if (Date.now() - shownAt < PROGRESS_MS) return;
            shownAt = Date.now();
            change(key, { sent });
          },
        });
        change(key, { state: "done", mediaId });
      } catch (e) {
        if (!r.stop.signal.aborted) change(key, { state: "failed", problem: problemOf(e) });
      }
    },
    [change],
  );

  function start(kind: ChosenFile["kind"], preview: string): ChosenFile {
    const key = crypto.randomUUID();
    running.current.set(key, { stop: new AbortController(), preview });
    return { key, kind, state: "preparing", preview, bytes: 0, sent: 0 };
  }

  async function chooseVideo(file: File) {
    setProblems([]);
    const preview = URL.createObjectURL(file);
    const video = await readVideo(preview);
    if (!video) {
      URL.revokeObjectURL(preview);
      setProblems([{ key: "videoUnreadable" }]);
      return;
    }
    for (const old of files.filter((f) => f.kind === "video")) remove(old.key);
    const entry = start("video", preview);
    setFiles((all) => [...all, { ...entry, state: "sending", bytes: file.size, video }]);
    await send(entry.key, file, { kind: "video", mimeType: videoType(file), sizeBytes: file.size, ...video });
  }

  async function choosePhotos(chosen: File[]) {
    const room = MAX_PHOTOS - files.filter((f) => f.kind === "photo").length;
    const added = chosen.slice(0, room).map((file) => ({ file, entry: start("photo", "") }));
    setProblems(chosen.length > room ? [{ key: "tooManyPhotos", values: { max: MAX_PHOTOS } }] : []);
    setFiles((all) => [...all, ...added.map((a) => a.entry)]);

    const waiting = [...added];
    const line = async () => {
      for (let next = waiting.shift(); next; next = waiting.shift()) {
        const { file, entry } = next;
        const photo = running.current.has(entry.key) ? await preparePhoto(file) : null;
        const r = running.current.get(entry.key);
        if (!r) continue; // taken out meanwhile
        if (!photo) {
          remove(entry.key);
          setProblems((all) => [...all, { key: "photoUnreadable", values: { name: file.name } }]);
          continue;
        }
        r.preview = URL.createObjectURL(photo.preview);
        change(entry.key, { state: "sending", preview: r.preview, bytes: photo.blob.size });
        await send(entry.key, photo.blob, {
          kind: "photo",
          mimeType: "image/jpeg",
          sizeBytes: photo.blob.size,
          width: photo.width,
          height: photo.height,
        });
      }
    };
    await Promise.all(Array.from({ length: PHOTOS_AT_ONCE }, line));
  }

  /** After saving: the files of the post stay, the others go. */
  const keepOnly = useCallback(
    (mediaIds: string[]) => {
      for (const [key, r] of [...running.current]) {
        if (r.mediaId && mediaIds.includes(r.mediaId)) running.current.delete(key);
        else drop(key);
      }
    },
    [drop],
  );

  // Leaving the screen stops the uploads and removes files that no post uses.
  useEffect(() => {
    const all = running.current;
    return () => {
      for (const key of [...all.keys()]) drop(key);
    };
  }, [drop]);

  return { files, problems, chooseVideo, choosePhotos, remove, keepOnly };
}
