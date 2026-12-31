"use client";

import { useEffect } from "react";

/** How long to wait before the next look. Most posts are ready in a minute. A slow one needs no look every few seconds. */
export function waitBeforeLook(watchedMs: number): number {
  if (watchedMs < 60_000) return 5_000;
  return watchedMs < 5 * 60_000 ? 15_000 : 30_000;
}

/**
 * Looks for news while `watching` is not empty, and once when the creator comes back to this tab.
 * Something new to watch starts the short waits again. A hidden tab does nothing at all, to save the phone.
 */
export function useLookAgain(watching: string, look: () => Promise<unknown>) {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    let start = Date.now();
    // The next look starts after the last one ended, so slow answers don't pile up.
    const next = () => {
      clearTimeout(timer);
      if (stopped || !watching || document.visibilityState !== "visible") return;
      timer = setTimeout(() => void look().finally(next), waitBeforeLook(Date.now() - start));
    };
    const onChange = () => {
      clearTimeout(timer);
      if (document.visibilityState !== "visible") return;
      start = Date.now();
      void look().finally(next);
    };
    next();
    document.addEventListener("visibilitychange", onChange);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onChange);
    };
  }, [watching, look]);
}
