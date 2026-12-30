"use client";

import { useSyncExternalStore } from "react";

export type PostViewMode = "grid" | "list";

const KEY = "post-view";
const CHANGED = "post-view-changed";

// The storage can be turned off in the browser. Then the choice lasts until the page is closed.
let last: PostViewMode = "grid";

function read(): PostViewMode {
  try {
    return localStorage.getItem(KEY) === "list" ? "list" : "grid";
  } catch {
    return last;
  }
}
function subscribe(changed: () => void) {
  window.addEventListener(CHANGED, changed);
  return () => window.removeEventListener(CHANGED, changed);
}
function choose(mode: PostViewMode) {
  last = mode;
  try {
    localStorage.setItem(KEY, mode);
  } catch {}
  window.dispatchEvent(new Event(CHANGED));
}

/** Cards or lines on the start screen. The browser remembers the choice. */
export function usePostView() {
  return [useSyncExternalStore(subscribe, read, () => "grid" as const), choose] as const;
}
