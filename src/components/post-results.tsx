"use client";

import { useEffect, useState } from "react";
import { ExternalLink, Loader2, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PLATFORM_NAMES, type Platform } from "@/platforms";
import type { PublishAnswer, PublishResult } from "@/connectors/types";
import { api } from "@/lib/api";

export type Attempt = {
  key: string;
  platform: Platform;
  attemptId?: string;
  startedAt: number;
  answer: PublishAnswer | { kind: "refused"; problems: string[] };
};

type View =
  | { tone: "progress"; text: string }
  | { tone: "live"; text: string; url?: string }
  | { tone: "action"; text: string }
  | { tone: "failed"; text: string; canRetry: boolean };

const POLL_MS = 5_000;
const GIVE_UP_MS = 20 * 60_000;
// Right after sending, Upload-Post may not know the request yet.
const NOT_FOUND_GRACE_MS = 60_000;

export function PostResults({
  attempts,
  onRetry,
  onStartOver,
  busy,
}: {
  attempts: Attempt[];
  onRetry: (platform: Platform) => void;
  onStartOver: () => void;
  busy: boolean;
}) {
  return (
    <Card className="py-5" aria-live="polite">
      <CardHeader className="px-6">
        <CardTitle className="text-lg font-bold">
          <h2>Results</h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-1 px-6">
        {attempts.map((a) => (
          <AttemptRow key={a.key} attempt={a} onRetry={onRetry} busy={busy} />
        ))}
        <Button variant="outline" className="mt-3 h-10 w-fit" onClick={onStartOver}>
          New post
        </Button>
      </CardContent>
    </Card>
  );
}

function firstView(a: Attempt): View {
  switch (a.answer.kind) {
    case "refused":
      return { tone: "failed", text: a.answer.problems.join(" "), canRetry: false };
    case "failed":
      return { tone: "failed", text: a.answer.reason, canRetry: true };
    case "unknown":
      return { tone: "progress", text: "No clear answer yet. Checking…" };
    case "accepted":
      return { tone: "progress", text: "Publishing…" };
  }
}

function AttemptRow({ attempt, onRetry, busy }: { attempt: Attempt; onRetry: (p: Platform) => void; busy: boolean }) {
  const [view, setView] = useState<View>(() => firstView(attempt));
  const shouldPoll = (attempt.answer.kind === "accepted" || attempt.answer.kind === "unknown") && attempt.attemptId;

  useEffect(() => {
    if (!shouldPoll) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;

    async function check() {
      if (stopped) return;
      if (Date.now() - attempt.startedAt > GIVE_UP_MS) {
        setView({ tone: "action", text: "Still no result. Look in the app before you post again." });
        return;
      }
      try {
        const r = await api<PublishResult>(
          `/api/posts/status?attemptId=${attempt.attemptId}&platform=${attempt.platform}`,
        );
        if (stopped) return;
        const done = show(r);
        if (!done) timer = setTimeout(check, POLL_MS);
      } catch {
        if (!stopped) timer = setTimeout(check, POLL_MS);
      }
    }

    function show(r: PublishResult): boolean {
      switch (r.state) {
        case "publishing":
          setView({ tone: "progress", text: "Publishing…" });
          return false;
        case "live":
          setView({ tone: "live", text: r.url ? "Posted" : "Posted, link coming", url: r.url });
          return true;
        case "needs_action":
          setView({ tone: "action", text: r.reason });
          return true;
        case "failed":
          setView({ tone: "failed", text: r.reason, canRetry: true });
          return true;
        case "not_found":
          if (Date.now() - attempt.startedAt < NOT_FOUND_GRACE_MS) return false;
          // They never got it, so posting again can't make a double post.
          setView({ tone: "failed", text: "Upload-Post never received it. You can post it again.", canRetry: true });
          return true;
      }
    }

    timer = setTimeout(check, 2_000);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [shouldPoll, attempt]);

  const badge = {
    progress: "bg-progress-bg text-progress",
    live: "bg-live-bg text-live",
    action: "bg-action-bg text-action",
    failed: "bg-failed-bg text-failed",
  }[view.tone];
  const word = { progress: "Publishing", live: "Live", action: "Needs you", failed: "Failed" }[view.tone];

  return (
    <div className="flex flex-col gap-1.5 border-t py-3 first:border-t-0">
      <div className="flex items-center gap-3">
        <span className="flex-1 font-semibold">{PLATFORM_NAMES[attempt.platform]}</span>
        <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${badge}`}>
          {view.tone === "progress" && <Loader2 className="size-3 animate-spin" aria-hidden="true" />}
          {word}
        </span>
      </div>
      <p className="text-muted-foreground text-sm">{view.text}</p>
      <div className="flex flex-wrap gap-2">
        {view.tone === "live" && view.url && (
          <a
            href={view.url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 text-sm font-semibold underline underline-offset-4"
          >
            Open the post <ExternalLink className="size-3.5" aria-hidden="true" />
          </a>
        )}
        {view.tone === "failed" && view.canRetry && (
          <Button variant="outline" size="sm" className="h-9" disabled={busy} onClick={() => onRetry(attempt.platform)}>
            <RotateCcw aria-hidden="true" /> Retry
          </Button>
        )}
      </div>
    </div>
  );
}
