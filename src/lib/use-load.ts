"use client";

import { useCallback, useEffect, useState } from "react";
import { api, problemOf } from "@/lib/api";
import type { Problem } from "@/platforms";

export type Loaded<T> = { status: "loading" } | { status: "error"; problem: Problem } | { status: "ready"; data: T };

/** Loads something from our API when the screen opens. reload() keeps the old data on the screen meanwhile. */
export function useLoad<T>(path: string) {
  const [state, setState] = useState<Loaded<T>>({ status: "loading" });

  const reload = useCallback(async () => {
    try {
      const data = await api<T>(path);
      // The same answer again: nothing is drawn again.
      setState((old) =>
        old.status === "ready" && JSON.stringify(old.data) === JSON.stringify(data) ? old : { status: "ready", data },
      );
    } catch (e) {
      setState((old) => (old.status === "ready" ? old : { status: "error", problem: problemOf(e) }));
    }
  }, [path]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const setData = useCallback((data: T) => setState({ status: "ready", data }), []);
  return { state, reload, setData };
}
