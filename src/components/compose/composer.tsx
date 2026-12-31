"use client";

import { useEffect, useId, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { CalendarClock, Check, Info, Send } from "lucide-react";
import { cn } from "cn";
import { BigButton, BigLink } from "@/components/actions";
import { ConfirmBox } from "@/components/confirm-box";
import { coverInput, inputClass, Segments } from "@/components/form";
import { KIND_ICONS } from "@/components/kind-icons";
import { LoadFailed, LoadingRows, LoadingText } from "@/components/load-state";
import { PlatformLogo } from "@/components/platform-logo";
import { ProblemAlert, ProblemList } from "@/components/problems";
import { ScheduleInput } from "@/components/schedule-input";
import { Screen, Section } from "@/components/section";
import { api, ApiError, problemOf } from "@/lib/api";
import type { AccountOptionsAnswer, AccountsAnswer, AccountView, NewPostAnswer, NewPostInput } from "@/lib/api-types";
import { guardLeaving } from "@/lib/leave-guard";
import { fromLocalInput } from "@/lib/time";
import { useLoad } from "@/lib/use-load";
import {
  checkTarget,
  PLATFORM_NAMES,
  PLATFORMS,
  RULES,
  tiktokPromoMissing,
  type MediaInfo,
  type Platform,
  type PostingOptions,
  type PostKind,
  type Problem,
  type Target,
} from "@/platforms";
import { FilePicker } from "./file-picker";
import { TikTokFields, VideoHint, YouTubeFields } from "./platform-options";
import { useFiles } from "./use-files";

const KINDS: PostKind[] = ["video", "photo", "text"];

const without = <T,>(all: Record<string, T>, id: string) =>
  Object.fromEntries(Object.entries(all).filter(([key]) => key !== id));

/** Nothing is chosen, and comments, Duet and Stitch are off. */
function emptyTarget(platform: Platform): Target {
  switch (platform) {
    case "tiktok":
      return {
        platform,
        options: {
          privacy: "",
          allowComments: false,
          allowDuet: false,
          allowStitch: false,
          promotes: false,
          paidPromotion: false,
          ownBrand: false,
        },
      };
    case "youtube":
      return { platform, options: { title: "", privacy: "", paidPromotion: null, madeForKids: null } };
    default:
      return { platform, options: {} };
  }
}

export function Composer({ firstKind }: { firstKind: PostKind }) {
  const t = useTranslations("compose");
  const { state, reload } = useLoad<AccountsAnswer>("/api/accounts");
  const accounts =
    state.status === "ready"
      ? PLATFORMS.flatMap((p) =>
          state.data.accounts.filter((a) => a.platform === p && a.inUse && a.status === "CONNECTED"),
        )
      : [];
  return (
    <Screen title={t("title")} wide>
      {state.status === "loading" && <LoadingRows rows={4} />}
      {state.status === "error" && <LoadFailed problem={state.problem} onRetry={reload} />}
      {state.status === "ready" && accounts.length === 0 && <NoAccounts />}
      {accounts.length > 0 && <Form accounts={accounts} firstKind={firstKind} />}
    </Screen>
  );
}

function NoAccounts() {
  const t = useTranslations("compose");
  const tHome = useTranslations("home");
  return (
    <div className="flex flex-col items-start gap-3">
      <p className="text-[15px]">{t("noAccounts")}</p>
      <BigLink href="/app/accounts">{tHome("connect")}</BigLink>
    </div>
  );
}

function Form({ accounts, firstKind }: { accounts: AccountView[]; firstKind: PostKind }) {
  const t = useTranslations("compose");
  const tProblems = useTranslations("problems");
  const router = useRouter();
  // Made once for this form. Sending twice, by a double tap or a lost answer, still saves one post.
  const [id] = useState(() => crypto.randomUUID());
  const [kind, setKind] = useState<PostKind>(firstKind);
  const files = useFiles();
  const [caption, setCaption] = useState("");
  const [chosen, setChosen] = useState<Record<string, Target>>({});
  const [allowed, setAllowed] = useState<Record<string, PostingOptions | Problem>>({});
  const [timing, setTiming] = useState<"now" | "later">("now");
  const [time, setTime] = useState("");
  const [sending, setSending] = useState(false);
  const [saved, setSaved] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [refused, setRefused] = useState<Record<string, Problem[]>>({}); // what the server found
  const [leaveTo, setLeaveTo] = useState<string | null>(null);

  const own = kind === "text" ? [] : files.files.filter((f) => f.kind === kind);
  const media: MediaInfo = {
    count: own.length,
    largestBytes: Math.max(0, ...own.map((f) => f.bytes)),
    video: own[0]?.video,
  };
  const picked = accounts.filter((a) => chosen[a.id] && !RULES[a.platform].unsupported(kind));

  const hasFiles = files.files.length > 0;
  useEffect(() => {
    if (hasFiles && !saved) return guardLeaving(setLeaveTo);
  }, [hasFiles, saved]);

  async function askTikTok(account: AccountView) {
    setAllowed((all) => without(all, account.id));
    let answer: PostingOptions | Problem;
    try {
      answer = await api<AccountOptionsAnswer>(`/api/accounts/${account.id}/options`);
    } catch (e) {
      answer = problemOf(e);
    }
    setAllowed((all) => ({ ...all, [account.id]: answer }));
  }

  function toggle(account: AccountView, on: boolean) {
    setRefused({});
    setChosen((all) => (on ? { ...all, [account.id]: emptyTarget(account.platform) } : without(all, account.id)));
    if (on && account.platform === "tiktok") void askTikTok(account);
  }

  const setTarget = (accountId: string, target: Target) => {
    setRefused({});
    setChosen((all) => ({ ...all, [accountId]: target }));
  };

  function problemsOf(account: AccountView): Problem[] {
    const options = allowed[account.id];
    if (account.platform === "tiktok" && (!options || "key" in options)) return [];
    // Without a file, "choose a file" is said once, at the bottom.
    if (kind !== "text" && !own.length) return [];
    const input = { kind, caption, media, account: options && !("key" in options) ? options : {} };
    return checkTarget(chosen[account.id], input);
  }

  const waitingForTikTok = picked.some((a) => {
    const options = allowed[a.id];
    return a.platform === "tiktok" && (!options || "key" in options);
  });
  const promoMissing = picked.some((a) => {
    const target = chosen[a.id];
    return target.platform === "tiktok" && tiktokPromoMissing(target.options);
  });
  const todo = [
    kind !== "text" && !own.length && t("todoFile"),
    own.length > 0 && own.some((f) => f.state !== "done") && t("todoUpload"),
    !picked.length && t("todoAccount"),
    promoMissing && tProblems("tiktokPromoMissing"),
    (waitingForTikTok || picked.some((a) => problemsOf(a).length > 0)) && t("todoChoices"),
    timing === "later" && !fromLocalInput(time) && t("todoTime"),
  ].filter((x) => x !== false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (todo.length || sending || saved) return;
    setSending(true);
    setProblem(null);
    setRefused({});
    const mediaIds = own.map((f) => f.mediaId!);
    const input: NewPostInput = {
      id,
      kind,
      caption,
      mediaIds,
      targets: picked.map((a) => ({ accountId: a.id, target: withoutHidden(chosen[a.id], kind, allowed[a.id]) })),
      scheduledAt: timing === "later" ? fromLocalInput(time)!.toISOString() : null,
    };
    try {
      await api<NewPostAnswer>("/api/posts", { method: "POST", json: input });
      setSaved(true);
      files.keepOnly(mediaIds);
      router.push(`/app/posts?saved=${timing}`);
    } catch (error) {
      setProblem(problemOf(error));
      if (error instanceof ApiError && error.targets) setRefused(error.targets);
      setSending(false);
    }
  }

  return (
    <form
      onSubmit={submit}
      className="grid items-start gap-5 lg:grid-cols-[1.35fr_1fr] lg:grid-rows-[auto_1fr]"
      noValidate
    >
      <Section title={t("step1")} className="lg:row-span-2">
        <Segments
          title={t("kind")}
          options={KINDS.map((k) => {
            const Icon = KIND_ICONS[k];
            return { value: k, label: t(k), icon: <Icon aria-hidden="true" /> };
          })}
          value={kind}
          onChange={setKind}
        />
        {kind !== "text" && <FilePicker key={kind} kind={kind} files={files} />}
        <Caption kind={kind} value={caption} onChange={setCaption} platforms={picked.map((a) => a.platform)} />
      </Section>

      <div className="flex flex-col gap-5">
        <Section title={t("step2")}>
          <ul className="flex flex-col gap-2.5">
            {accounts.map((account) => (
              <AccountChoice
                key={account.id}
                account={account}
                kind={kind}
                target={chosen[account.id]}
                allowed={allowed[account.id]}
                media={media}
                problems={[...(chosen[account.id] ? problemsOf(account) : []), ...(refused[account.id] ?? [])]}
                onToggle={(on) => toggle(account, on)}
                onChange={(target) => setTarget(account.id, target)}
                onRetry={() => void askTikTok(account)}
              />
            ))}
          </ul>
        </Section>

        <Section title={t("step3")}>
          <Segments
            title={t("step3")}
            options={[
              { value: "now", label: t("now"), icon: <Send aria-hidden="true" /> },
              { value: "later", label: t("later"), icon: <CalendarClock aria-hidden="true" /> },
            ]}
            value={timing}
            onChange={setTiming}
          />
          {timing === "later" && (
            <ScheduleInput label={t("time")} hint={t("timeHint")} value={time} onChange={setTime} />
          )}
        </Section>
      </div>

      {/* On a phone it stays above the menu, so posting is always one tap away. */}
      <div className="bg-card border-border sticky bottom-[calc(4rem+env(safe-area-inset-bottom)+1px)] z-10 -mx-4 flex flex-col gap-2.5 border-t px-4 py-3 sm:-mx-6 sm:px-6 md:static md:mx-0 md:border-0 md:bg-transparent md:p-0">
        {leaveTo && (
          <ConfirmBox
            title={t("leaveTitle")}
            text={t("leave")}
            yes={t("leaveYes")}
            no={t("stay")}
            onYes={() => {
              setSaved(true); // nothing to guard any more
              router.push(leaveTo);
            }}
            onNo={() => setLeaveTo(null)}
          />
        )}
        <ProblemAlert problem={problem} />
        {todo.length > 0 && (
          <p id="todo" className="text-muted-foreground flex items-center gap-2 text-sm leading-snug font-semibold">
            <Info className="size-4 shrink-0" aria-hidden="true" />
            {todo[0]}
          </p>
        )}
        <BigButton
          type="submit"
          disabled={todo.length > 0 || sending || saved}
          aria-describedby={todo.length ? "todo" : undefined}
          className="min-h-13 w-full text-base"
        >
          {t(sending ? "sending" : timing === "now" ? "sendNow" : "sendLater")}
        </BigButton>
      </div>
    </form>
  );
}

/** A photo post has no Duet or Stitch, and what the account turned off stays off. */
function withoutHidden(target: Target, kind: PostKind, options: PostingOptions | Problem | undefined): Target {
  if (target.platform !== "tiktok") return target;
  const off = options && !("key" in options) ? options.tiktok : undefined;
  const o = target.options;
  return {
    platform: "tiktok",
    options: {
      ...o,
      allowComments: o.allowComments && !off?.commentsOff,
      allowDuet: o.allowDuet && kind === "video" && !off?.duetOff,
      allowStitch: o.allowStitch && kind === "video" && !off?.stitchOff,
    },
  };
}

/** The text is never cut off while typing: that could break a Khmer letter in two. The count turns red instead. */
function Caption(props: { kind: PostKind; value: string; onChange: (value: string) => void; platforms: Platform[] }) {
  const t = useTranslations("compose");
  const id = useId();
  const platforms = [...new Set(props.platforms)];
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold">
        {t(props.kind === "text" ? "postText" : "caption")}
      </label>
      <textarea
        id={id}
        rows={5}
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
        placeholder={t("captionPlaceholder")}
        aria-describedby={`${id}-count`}
        className={cn(inputClass, "field-sizing-content max-h-96 min-h-40 py-3 leading-relaxed")}
      />
      <div id={`${id}-count`} className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-0.5 text-sm tabular-nums">
        {platforms.includes("youtube") && <p className="w-full">{t("captionYoutube")}</p>}
        {platforms.map((p) => {
          const max = RULES[p].captionLimit(props.kind);
          const used = RULES[p].captionSize(props.value);
          return (
            <p key={p} className={cn(used > max && "text-failed font-semibold")}>
              {t(p === "youtube" ? "countBytes" : "count", {
                platform: PLATFORM_NAMES[p],
                used: used.toLocaleString("en"),
                max: max.toLocaleString("en"),
              })}
            </p>
          );
        })}
      </div>
    </div>
  );
}

function AccountChoice({
  account,
  kind,
  target,
  allowed,
  media,
  problems,
  onToggle,
  onChange,
  onRetry,
}: {
  account: AccountView;
  kind: PostKind;
  target: Target | undefined;
  allowed: PostingOptions | Problem | undefined;
  media: MediaInfo;
  problems: Problem[];
  onToggle: (on: boolean) => void;
  onChange: (target: Target) => void;
  onRetry: () => void;
}) {
  const t = useTranslations("compose");
  const unsupported = RULES[account.platform].unsupported(kind);
  const open = target && !unsupported;
  return (
    <li
      className={cn(
        "rounded-lg border",
        open ? "border-primary ring-primary ring-1" : "border-foreground/15",
        unsupported && "bg-background border-transparent",
      )}
    >
      <label
        className={cn(
          "has-focus-visible:ring-ring relative flex min-h-16 items-center gap-3 rounded-lg px-3 py-2.5 has-focus-visible:ring-2",
          open && "bg-secondary",
          open && "not-last:rounded-b-none",
        )}
      >
        <input
          type="checkbox"
          checked={Boolean(open)}
          disabled={unsupported !== null}
          onChange={(e) => onToggle(e.target.checked)}
          className={coverInput}
        />
        <PlatformLogo platform={account.platform} className={cn(unsupported && "opacity-50")} />
        <span className="flex min-w-0 flex-1 flex-col leading-snug">
          <span className={cn("text-[15px] font-semibold break-words", unsupported && "text-muted-foreground")}>
            {account.name}
          </span>
          <span className="text-muted-foreground text-sm">
            {unsupported ? <Unsupported problem={unsupported} /> : PLATFORM_NAMES[account.platform]}
          </span>
        </span>
        {!unsupported && (
          <span
            aria-hidden="true"
            className={cn(
              "grid size-6 shrink-0 place-items-center rounded-md border-2",
              open ? "bg-primary border-primary text-primary-foreground" : "border-input bg-card",
            )}
          >
            {open && <Check className="size-4" strokeWidth={3.5} />}
          </span>
        )}
      </label>
      {open && (
        <div className="flex flex-col gap-5 p-4 empty:hidden">
          {kind === "video" && <VideoHint platform={account.platform} video={media.video} />}
          {target.platform === "youtube" && (
            <YouTubeFields options={target.options} onChange={(options) => onChange({ ...target, options })} />
          )}
          {target.platform === "tiktok" &&
            (!allowed ? (
              <LoadingText text={t("loadingOptions")} />
            ) : "key" in allowed ? (
              <LoadFailed problem={allowed} onRetry={onRetry} />
            ) : allowed.tiktok ? (
              <TikTokFields
                kind={kind}
                options={target.options}
                allowed={allowed.tiktok}
                onChange={(options) => onChange({ ...target, options })}
              />
            ) : (
              <LoadFailed problem={{ key: "partnerDown" }} onRetry={onRetry} />
            ))}
          <ProblemList problems={problems} />
        </div>
      )}
    </li>
  );
}

function Unsupported({ problem }: { problem: Problem }) {
  const t = useTranslations("problems");
  return t(problem.key, problem.values);
}
