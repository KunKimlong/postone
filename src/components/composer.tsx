"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { FileVideo, ImageIcon, Loader2, Send, Type } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { NoKeyNotice, TestModeNotice } from "@/components/setup-notice";
import { PostResults, type Attempt } from "@/components/post-results";
import {
  PLATFORMS,
  PLATFORM_NAMES,
  RULES,
  TIKTOK_PRIVACY_NAMES,
  checkTarget,
  facebookVideoType,
  type AccountInfo,
  type MediaInfo,
  type Platform,
  type PostKind,
  type Target,
  type TikTokOptions,
} from "@/platforms";
import type { AccountsOverview, PublishAnswer } from "@/connectors/types";
import { api } from "@/lib/api";
import { useAccounts } from "@/lib/use-accounts";

type VideoInfo = NonNullable<MediaInfo["video"]>;
type Outcome = {
  platform: Platform;
  attemptId?: string;
  answer: PublishAnswer | { kind: "refused"; problems: string[] };
};

const KINDS: { kind: PostKind; label: string; icon: typeof FileVideo }[] = [
  { kind: "video", label: "Video", icon: FileVideo },
  { kind: "photo", label: "Photos", icon: ImageIcon },
  { kind: "text", label: "Text", icon: Type },
];

function readVideo(file: File): Promise<VideoInfo> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const el = document.createElement("video");
    el.preload = "metadata";
    el.onloadedmetadata = () => {
      resolve({ width: el.videoWidth, height: el.videoHeight, seconds: el.duration });
      URL.revokeObjectURL(url);
    };
    el.onerror = () => {
      reject(new Error("This video can't be read. Try an MP4 file."));
      URL.revokeObjectURL(url);
    };
    el.src = url;
  });
}

const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

export function Composer() {
  const { state } = useAccounts();
  if (state.status === "loading") {
    return (
      <p className="text-muted-foreground flex items-center gap-2">
        <Loader2 className="size-4 animate-spin" aria-hidden="true" /> Loading your accounts…
      </p>
    );
  }
  if (state.status === "no-key") return <NoKeyNotice />;
  if (state.status === "error") return <p className="text-failed font-semibold">{state.message}</p>;
  return (
    <>
      {state.testMode && <TestModeNotice />}
      <ComposerForm accounts={state.data} />
    </>
  );
}

function ComposerForm({ accounts }: { accounts: AccountsOverview }) {
  const [kind, setKind] = useState<PostKind>("video");
  const [files, setFiles] = useState<File[]>([]);
  const [video, setVideo] = useState<VideoInfo | undefined>();
  const [fileError, setFileError] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const [chosen, setChosen] = useState<Record<Platform, boolean>>({ facebook: false, tiktok: false, telegram: false });
  const [pageId, setPageId] = useState(accounts.facebookPages.length === 1 ? accounts.facebookPages[0].id : "");
  const [tiktok, setTiktok] = useState<TikTokOptions>({
    privacy: "",
    allowComments: false,
    allowDuet: false,
    allowStitch: false,
  });
  const [sending, setSending] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const fileInput = useRef<HTMLInputElement>(null);

  const connected = useMemo(() => new Set(accounts.accounts.map((a) => a.platform)), [accounts]);
  const accountInfo: AccountInfo = {
    facebookPageIds: accounts.facebookPages.map((p) => p.id),
    tiktokPrivacyOptions: accounts.tiktok?.privacyOptions,
    tiktokMaxVideoSeconds: accounts.tiktok?.maxVideoSeconds,
  };
  const media: MediaInfo = { count: files.length, largestBytes: Math.max(0, ...files.map((f) => f.size)), video };

  function targetFor(platform: Platform): Target {
    if (platform === "facebook") return { platform, options: { pageId } };
    if (platform === "tiktok") return { platform, options: tiktok };
    return { platform, options: {} };
  }

  // Why each place can't be used now, from the same rules the server checks.
  const blocked: Record<Platform, string | null> = {
    facebook: null,
    tiktok: null,
    telegram: null,
  };
  for (const p of PLATFORMS) {
    blocked[p] = !connected.has(p) ? "Not connected" : RULES[p].unsupported(kind);
  }
  const selected = PLATFORMS.filter((p) => chosen[p] && !blocked[p]);
  const problems: Partial<Record<Platform, string[]>> = {};
  for (const p of selected) {
    const r = checkTarget(targetFor(p), { kind, caption, media, account: accountInfo });
    if (!r.ok) problems[p] = r.problems;
  }
  const missingFile = kind !== "text" && files.length === 0;
  const canSend = selected.length > 0 && !missingFile && Object.keys(problems).length === 0 && !sending;

  async function chooseFiles(list: FileList | null) {
    setFileError(null);
    setVideo(undefined);
    const picked = Array.from(list ?? []);
    setFiles(picked);
    if (kind === "video" && picked[0]) {
      try {
        setVideo(await readVideo(picked[0]));
      } catch (e) {
        setFileError(e instanceof Error ? e.message : "This video can't be read.");
      }
    }
  }

  function changeKind(next: PostKind) {
    setKind(next);
    setFiles([]);
    setVideo(undefined);
    setFileError(null);
    if (fileInput.current) fileInput.current.value = "";
  }

  async function send(platforms: Platform[]) {
    setSending(true);
    setFormError(null);
    const body = new FormData();
    body.append("post", JSON.stringify({ kind, caption, video, targets: platforms.map(targetFor) }));
    for (const f of files) body.append("files", f);
    try {
      const { outcomes } = await api<{ outcomes: Outcome[] }>("/api/posts", { method: "POST", body });
      setAttempts((old) => [
        ...outcomes.map((o) => ({ ...o, key: o.attemptId ?? `${o.platform}-${Date.now()}`, startedAt: Date.now() })),
        ...old.filter((a) => !platforms.includes(a.platform)),
      ]);
    } catch (e) {
      setFormError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setSending(false);
    }
  }

  function startOver() {
    setAttempts([]);
    setCaption("");
    changeKind(kind);
  }

  const tightest = selected.length ? Math.min(...selected.map((p) => RULES[p].captionLimit(kind))) : null;

  return (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="flex flex-col gap-5">
        <Card className="py-5">
          <CardHeader className="px-6">
            <CardTitle className="text-lg font-bold">
              <h2>What are you posting?</h2>
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4 px-6">
            <div role="radiogroup" aria-label="Type of post" className="flex flex-wrap gap-2">
              {KINDS.map(({ kind: k, label, icon: Icon }) => (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={kind === k}
                  onClick={() => changeKind(k)}
                  className={cn(
                    "focus-visible:ring-ring/40 flex min-h-11 items-center gap-2 rounded-xl border px-4 text-[15px] font-semibold outline-none focus-visible:ring-3",
                    kind === k ? "border-primary bg-secondary text-secondary-foreground" : "bg-card hover:bg-muted",
                  )}
                >
                  <Icon className="size-4" aria-hidden="true" />
                  {label}
                </button>
              ))}
            </div>

            {kind !== "text" && (
              <div className="flex flex-col gap-2">
                <label className="text-sm font-semibold" htmlFor="files">
                  {kind === "video" ? "Video file" : "Photos"}
                </label>
                <input
                  id="files"
                  ref={fileInput}
                  type="file"
                  accept={kind === "video" ? "video/*" : "image/*"}
                  multiple={kind === "photo"}
                  onChange={(e) => void chooseFiles(e.target.files)}
                  className="file:border-input file:bg-card text-[15px] file:mr-3 file:h-10 file:cursor-pointer file:rounded-lg file:border file:px-4 file:font-semibold"
                />
                {files.length > 0 && (
                  <p className="text-muted-foreground text-sm">
                    {kind === "video" && files[0]
                      ? `${files[0].name} · ${mb(files[0].size)}${
                          video ? ` · ${Math.round(video.seconds)} s · ${video.width}×${video.height}` : ""
                        }`
                      : `${files.length} photo${files.length > 1 ? "s" : ""} · largest ${mb(media.largestBytes)}`}
                  </p>
                )}
                {kind === "video" && video && chosen.facebook && !blocked.facebook && (
                  <p className="text-muted-foreground text-sm">
                    On Facebook this will be a <b>{facebookVideoType(video) === "REELS" ? "Reel" : "normal video"}</b>.
                  </p>
                )}
                {fileError && <p className="text-failed text-sm font-semibold">{fileError}</p>}
              </div>
            )}

            <div className="flex flex-col gap-2">
              <label className="text-sm font-semibold" htmlFor="caption">
                {kind === "text" ? "Text" : "Caption"}
              </label>
              <textarea
                id="caption"
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                rows={6}
                lang="km"
                className="border-input bg-card focus-visible:border-ring focus-visible:ring-ring/30 w-full rounded-lg border p-3 text-[15px] leading-relaxed outline-none focus-visible:ring-3"
                placeholder="Write in Khmer or English"
              />
              <p
                className={cn(
                  "text-sm",
                  tightest !== null && caption.length > tightest
                    ? "text-failed font-semibold"
                    : "text-muted-foreground",
                )}
              >
                {caption.length.toLocaleString("en")}
                {tightest !== null && ` of ${tightest.toLocaleString("en")} characters`}
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-col gap-5">
        <Card className="py-5">
          <CardHeader className="px-6">
            <CardTitle className="text-lg font-bold">
              <h2>Where to post</h2>
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 px-6">
            {PLATFORMS.map((p) => (
              <div key={p} className={cn("rounded-xl border p-3.5", chosen[p] && !blocked[p] && "border-primary")}>
                <label
                  className={cn("flex min-h-8 items-center gap-3 font-semibold", blocked[p] && "text-muted-foreground")}
                >
                  <input
                    type="checkbox"
                    className="accent-primary size-5"
                    checked={chosen[p] && !blocked[p]}
                    disabled={Boolean(blocked[p])}
                    onChange={(e) => setChosen((c) => ({ ...c, [p]: e.target.checked }))}
                  />
                  <span className="flex-1">{PLATFORM_NAMES[p]}</span>
                  {blocked[p] && <span className="text-xs font-semibold">{blocked[p]}</span>}
                </label>

                {p === "facebook" && chosen.facebook && !blocked.facebook && (
                  <label className="mt-3 flex flex-col gap-1.5 text-sm font-semibold">
                    Page
                    <select
                      value={pageId}
                      onChange={(e) => setPageId(e.target.value)}
                      className="border-input bg-card h-11 rounded-lg border px-3 text-[15px] font-normal"
                    >
                      <option value="">Choose a Page</option>
                      {accounts.facebookPages.map((page) => (
                        <option key={page.id} value={page.id}>
                          {page.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                {p === "tiktok" && chosen.tiktok && !blocked.tiktok && (
                  <TikTokChoices
                    kind={kind}
                    options={tiktok}
                    onChange={setTiktok}
                    allowed={accounts.tiktok?.privacyOptions ?? []}
                  />
                )}

                {problems[p] && (
                  <ul className="text-failed mt-2 space-y-0.5 text-sm">
                    {problems[p]!.map((m) => (
                      <li key={m}>{m}</li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
            {connected.size < 3 && (
              <p className="text-muted-foreground text-sm">
                <Link href="/accounts" className="text-foreground font-semibold underline underline-offset-4">
                  Connect more accounts
                </Link>
              </p>
            )}
          </CardContent>
        </Card>

        <Button size="lg" className="h-12 text-base font-bold" disabled={!canSend} onClick={() => void send(selected)}>
          {sending ? (
            <Loader2 className="size-5 animate-spin" aria-hidden="true" />
          ) : (
            <Send className="size-5" aria-hidden="true" />
          )}
          {sending ? "Sending…" : "Post now"}
        </Button>
        {missingFile && selected.length > 0 && (
          <p className="text-muted-foreground text-sm">Choose {kind === "video" ? "a video" : "photos"} first.</p>
        )}
        {formError && <p className="text-failed text-sm font-semibold">{formError}</p>}

        {attempts.length > 0 && (
          <PostResults
            attempts={attempts}
            onRetry={(platform) => void send([platform])}
            onStartOver={startOver}
            busy={sending}
          />
        )}
      </div>
    </div>
  );
}

function TikTokChoices({
  kind,
  options,
  onChange,
  allowed,
}: {
  kind: PostKind;
  options: TikTokOptions;
  onChange: (o: TikTokOptions) => void;
  allowed: string[];
}) {
  return (
    <div className="mt-3 flex flex-col gap-3 text-sm">
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1 font-semibold">Who can see it</legend>
        {allowed.length === 0 && <p className="text-action">TikTok gave no choices. Reconnect TikTok.</p>}
        {allowed.map((value) => (
          <label key={value} className="flex min-h-8 items-center gap-2.5">
            <input
              type="radio"
              name="tiktok-privacy"
              className="accent-primary size-4"
              checked={options.privacy === value}
              onChange={() => onChange({ ...options, privacy: value })}
            />
            {TIKTOK_PRIVACY_NAMES[value] ?? value}
          </label>
        ))}
      </fieldset>
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1 font-semibold">Allow people to</legend>
        <Toggle
          label="Comment"
          checked={options.allowComments}
          onChange={(v) => onChange({ ...options, allowComments: v })}
        />
        {kind === "video" && (
          <>
            <Toggle label="Duet" checked={options.allowDuet} onChange={(v) => onChange({ ...options, allowDuet: v })} />
            <Toggle
              label="Stitch"
              checked={options.allowStitch}
              onChange={(v) => onChange({ ...options, allowStitch: v })}
            />
          </>
        )}
      </fieldset>
      <p className="text-muted-foreground">
        By posting, you agree to TikTok&apos;s{" "}
        <a
          href="https://www.tiktok.com/legal/page/global/music-usage-confirmation/en"
          target="_blank"
          rel="noreferrer"
          className="text-foreground font-semibold underline underline-offset-4"
        >
          Music Usage Confirmation
        </a>
        .
      </p>
    </div>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex min-h-8 items-center gap-2.5">
      <input
        type="checkbox"
        className="accent-primary size-4"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      {label}
    </label>
  );
}
