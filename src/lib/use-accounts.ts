"use client";

import { useCallback, useEffect, useState } from "react";
import type { AccountsOverview } from "@/connectors/types";
import { api } from "@/lib/api";

export type AccountsState =
  | { status: "loading" }
  | { status: "no-key" }
  | { status: "error"; message: string }
  | { status: "ready"; data: AccountsOverview; testMode: boolean };

export function useAccounts() {
  const [state, setState] = useState<AccountsState>({ status: "loading" });

  const reload = useCallback(async () => {
    try {
      const r = await api<{ configured: boolean; testMode?: boolean } & Partial<AccountsOverview>>("/api/accounts");
      if (!r.configured) return setState({ status: "no-key" });
      setState({
        status: "ready",
        testMode: Boolean(r.testMode),
        data: {
          profileExists: r.profileExists ?? false,
          accounts: r.accounts ?? [],
          facebookPages: r.facebookPages ?? [],
          facebookPagesProblem: r.facebookPagesProblem,
          tiktok: r.tiktok,
          tiktokProblem: r.tiktokProblem,
        },
      });
    } catch (e) {
      setState({ status: "error", message: e instanceof Error ? e.message : "Something went wrong." });
    }
  }, []);

  useEffect(() => {
    // Loads once when the screen opens; reload() is called again after a change.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void reload();
  }, [reload]);

  return { state, reload };
}
