"use client";

import { useState } from "react";
import { ExternalLink, Loader2, RefreshCw, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { NoKeyNotice, TestModeNotice } from "@/components/setup-notice";
import { PLATFORM_NAMES, TIKTOK_PRIVACY_NAMES, type Platform } from "@/platforms";
import type { AccountsOverview } from "@/connectors/types";
import { api } from "@/lib/api";
import { useAccounts } from "@/lib/use-accounts";

const inputClass =
  "h-11 w-full rounded-lg border border-input bg-card px-3 text-[15px] outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30";

export function AccountsPanel() {
  const { state, reload } = useAccounts();

  if (state.status === "loading") {
    return (
      <p className="text-muted-foreground flex items-center gap-2">
        <Loader2 className="size-4 animate-spin" aria-hidden="true" /> Loading accounts…
      </p>
    );
  }
  if (state.status === "no-key") return <NoKeyNotice />;
  if (state.status === "error") {
    return (
      <Card className="gap-3 px-6 py-5">
        <p className="text-failed font-semibold">{state.message}</p>
        <Button variant="outline" className="w-fit" onClick={() => void reload()}>
          Try again
        </Button>
      </Card>
    );
  }

  const data = state.data;
  return (
    <>
      {state.testMode && <TestModeNotice />}
      <ConnectCard data={data} onReload={reload} />
      <TelegramCard data={data} onConnected={reload} />
    </>
  );
}

function AccountRow({ data, platform }: { data: AccountsOverview; platform: Platform }) {
  const account = data.accounts.find((a) => a.platform === platform);
  return (
    <div className="flex min-h-14 items-center gap-3 border-t py-2 first:border-t-0">
      <div className="flex-1">
        <p className="font-semibold">{PLATFORM_NAMES[platform]}</p>
        <p className="text-muted-foreground text-sm">{account ? account.name : "Not connected"}</p>
      </div>
      {account?.isTest ? (
        <span className="bg-progress-bg text-progress rounded-full px-3 py-1 text-xs font-bold">Test account</span>
      ) : account ? (
        account.needsReconnect ? (
          <span className="bg-action-bg text-action rounded-full px-3 py-1 text-xs font-bold">Reconnect</span>
        ) : (
          <span className="bg-live-bg text-live rounded-full px-3 py-1 text-xs font-bold">Connected</span>
        )
      ) : (
        <span className="bg-muted text-muted-foreground rounded-full px-3 py-1 text-xs font-bold">Not connected</span>
      )}
    </div>
  );
}

function ConnectCard({ data, onReload }: { data: AccountsOverview; onReload: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function connect() {
    setBusy(true);
    setError(null);
    try {
      const { url } = await api<{ url: string }>("/api/accounts/connect", { method: "POST" });
      window.location.assign(url);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
      setBusy(false);
    }
  }

  return (
    <Card className="py-5">
      <CardHeader className="px-6">
        <CardTitle className="text-lg font-bold">
          <h2>Facebook and TikTok</h2>
        </CardTitle>
        <CardDescription className="text-[15px]">
          You connect them on a page of <b>Upload-Post</b>, our partner that sends the posts. Facebook and TikTok will
          show the name &quot;Upload-Post&quot;. That is normal.
        </CardDescription>
        <CardAction>
          <Button variant="ghost" size="icon" aria-label="Check the accounts again" onClick={() => void onReload()}>
            <RefreshCw aria-hidden="true" />
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 px-6">
        <div>
          <AccountRow data={data} platform="facebook" />
          {data.facebookPages.length > 0 && (
            <p className="text-muted-foreground pb-2 text-sm">
              Pages: {data.facebookPages.map((p) => p.name).join(", ")}
            </p>
          )}
          {data.facebookPagesProblem && <p className="text-action pb-2 text-sm">{data.facebookPagesProblem}</p>}
          <AccountRow data={data} platform="tiktok" />
          {data.tiktok && (
            <p className="text-muted-foreground pb-2 text-sm">
              Who can see posts:{" "}
              {data.tiktok.privacyOptions.map((o) => TIKTOK_PRIVACY_NAMES[o] ?? o).join(", ") || "no choices"}
            </p>
          )}
          {data.tiktokProblem && <p className="text-action pb-2 text-sm">{data.tiktokProblem}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button size="lg" className="h-11 px-5 text-base font-bold" disabled={busy} onClick={() => void connect()}>
            {busy ? (
              <Loader2 className="size-5 animate-spin" aria-hidden="true" />
            ) : (
              <ExternalLink className="size-5" aria-hidden="true" />
            )}
            Connect or reconnect
          </Button>
          <p className="text-muted-foreground text-sm">You come back here when you finish.</p>
        </div>
        {error && <p className="text-failed text-sm font-semibold">{error}</p>}
      </CardContent>
    </Card>
  );
}

function TelegramCard({ data, onConnected }: { data: AccountsOverview; onConnected: () => Promise<void> }) {
  const [botToken, setBotToken] = useState("");
  const [chatId, setChatId] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      await api("/api/accounts/telegram", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ botToken, chatId }),
      });
      setBotToken("");
      setMessage({ ok: true, text: "Telegram is connected." });
      await onConnected();
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : "Something went wrong." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="py-5">
      <CardHeader className="px-6">
        <CardTitle className="text-lg font-bold">
          <h2>Telegram channel or group</h2>
        </CardTitle>
        <CardDescription className="text-[15px]">
          Your own Telegram bot sends the posts. Upload-Post keeps its token; PostOne doesn&apos;t.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 px-6">
        <AccountRow data={data} platform="telegram" />
        <ol className="text-muted-foreground list-decimal space-y-1 pl-5 text-[15px]">
          <li>In Telegram, open @BotFather, send /newbot and copy the token it gives you.</li>
          <li>Add the bot to your channel or group as an administrator that can post.</li>
          <li>Use @channelname for a public channel. For a private one, use its number, like -1001234567890.</li>
        </ol>
        <form onSubmit={(e) => void save(e)} className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5 text-sm font-semibold">
              Bot token
              <input
                className={inputClass}
                type="password"
                autoComplete="off"
                required
                value={botToken}
                onChange={(e) => setBotToken(e.target.value)}
                placeholder="123456789:AA…"
              />
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-semibold">
              Channel or group
              <input
                className={inputClass}
                required
                value={chatId}
                onChange={(e) => setChatId(e.target.value)}
                placeholder="@mychannel"
              />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" variant="outline" className="h-11 px-5 text-[15px] font-bold" disabled={busy}>
              {busy ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Send className="size-4" aria-hidden="true" />
              )}
              {data.accounts.some((a) => a.platform === "telegram") ? "Replace Telegram" : "Connect Telegram"}
            </Button>
            {message && (
              <p
                role="status"
                className={message.ok ? "text-live text-sm font-semibold" : "text-failed text-sm font-semibold"}
              >
                {message.text}
              </p>
            )}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
