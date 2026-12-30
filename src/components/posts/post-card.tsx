"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { cn } from "cn";
import { ArrowUpRight } from "lucide-react";
import { BigButton, BigLink, textLink } from "@/components/actions";
import { PostStatus } from "@/components/badges";
import { ConfirmBox } from "@/components/confirm-box";
import { KIND_ICONS } from "@/components/kind-icons";
import { PlatformLogo } from "@/components/platform-logo";
import { ProblemAlert } from "@/components/problems";
import { ScheduleInput } from "@/components/schedule-input";
import { panel } from "@/components/section";
import { api, problemOf } from "@/lib/api";
import type { PostView, TargetAction, TargetView } from "@/lib/api-types";
import { buttonsFor, isTryingAgain } from "@/lib/post-actions";
import { fromLocalInput, toLocalInput } from "@/lib/time";
import { useWhen } from "@/lib/use-when";
import { PLATFORM_NAMES, type Platform, type Problem } from "@/platforms";

/** Telegram gives the link at once, or never: messages in a small group have none. */
const withoutLink = (platform: Platform) =>
  platform === "tiktok" ? "linkComing" : platform === "telegram" ? "noLink" : "linkComingOther";

export function PostCard({ post, refresh }: { post: PostView; refresh: () => Promise<void> }) {
  const t = useTranslations("posts");
  const tCompose = useTranslations("compose");
  const when = useWhen();
  const [open, setOpen] = useState(false);
  const long = post.caption.length > 160 || post.caption.split("\n").length > 3;
  const kind = post.kind === "photo" ? tCompose("photoCount", { count: post.mediaCount }) : tCompose(post.kind);
  const Icon = KIND_ICONS[post.kind];
  return (
    <article className={panel}>
      <div className="flex flex-col gap-2 p-4 sm:px-5">
        <p className="text-muted-foreground flex items-center gap-2 text-sm">
          <Icon className="size-4 shrink-0" aria-hidden="true" />
          <span>
            {kind} · <time dateTime={post.createdAt}>{when.time(post.createdAt)}</time>
          </span>
        </p>
        <p
          className={cn(
            "text-base leading-relaxed font-medium break-words whitespace-pre-wrap",
            !open && "line-clamp-3",
          )}
        >
          {post.caption || <span className="text-muted-foreground">{t("noText")}</span>}
        </p>
        {long && (
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
            className={cn(textLink, "self-start")}
          >
            {t(open ? "showLess" : "showAll")}
          </button>
        )}
      </div>
      <ul className="flex flex-col">
        {post.targets.map((target) => (
          <li key={target.id} className="border-border border-t px-4 py-3.5 sm:px-5">
            <TargetRow target={target} post={post} refresh={refresh} />
          </li>
        ))}
      </ul>
    </article>
  );
}

type Asking = "cancel" | "post-now" | "post-again" | "time" | null;

function TargetRow({ target, post, refresh }: { target: TargetView; post: PostView; refresh: () => Promise<void> }) {
  const t = useTranslations("posts");
  const tCommon = useTranslations("common");
  const tReason = useTranslations("reasons");
  const tCompose = useTranslations("compose");
  const [asking, setAsking] = useState<Asking>(null);
  const [time, setTime] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const buttons = buttonsFor(target, post);
  const account = `${target.accountName} (${PLATFORM_NAMES[target.platform]})`;

  async function send(action: TargetAction) {
    setBusy(true);
    setProblem(null);
    try {
      await api(`/api/targets/${target.id}`, { method: "POST", json: action });
      setAsking(null);
    } catch (e) {
      setProblem(problemOf(e));
    }
    await refresh(); // also after a mistake: the status may have changed in the meantime
    setBusy(false);
  }

  function saveTime() {
    const at = fromLocalInput(time);
    if (at) void send({ action: "reschedule", at: at.toISOString() });
    else setProblem({ key: "timeMissing" });
  }

  const label = (text: string) => `${text}: ${account}`; // several accounts have the same buttons
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start gap-3">
        <PlatformLogo platform={target.platform} named />
        <div className="flex min-h-10 min-w-0 flex-1 flex-col justify-center gap-0.5">
          <div className="flex items-start justify-between gap-3">
            <span className="min-w-0 text-[15px] leading-snug font-semibold break-words">{target.accountName}</span>
            <PostStatus status={target.status} />
          </div>
          {target.title && <span className="text-sm break-words">{target.title}</span>}
          <Explanation target={target} />
        </div>
      </div>

      {target.reason && (target.status === "NEEDS_ACTION" || target.status === "FAILED") && (
        <p className="text-[15px] leading-relaxed">
          {tReason.has(target.reason) ? tReason(target.reason) : tReason("unknown")}
        </p>
      )}
      {target.status === "FAILED" && post.filesDeleted && target.reason !== "file_deleted" && (
        <p className="text-muted-foreground text-sm">{t("filesDeleted")}</p>
      )}
      <ProblemAlert problem={problem} />

      {asking === "cancel" && (
        <ConfirmBox
          text={t("cancelAsk", { account })}
          yes={t("cancelYes")}
          no={t("keep")}
          busy={busy}
          onYes={() => void send({ action: "cancel" })}
          onNo={() => setAsking(null)}
        />
      )}
      {asking === "post-now" && (
        <ConfirmBox
          text={t("postNowAsk", { account })}
          yes={t("postNowYes")}
          no={tCommon("cancel")}
          busy={busy}
          onYes={() => void send({ action: "post-now" })}
          onNo={() => setAsking(null)}
        />
      )}
      {asking === "post-again" && (
        <ConfirmBox
          text={t("notThereAsk")}
          yes={t("notThereYes")}
          no={tCommon("back")}
          busy={busy}
          onYes={() => void send({ action: "post-now" })}
          onNo={() => setAsking(null)}
        />
      )}
      {asking === "time" && (
        <div className="bg-muted flex flex-col gap-3 rounded-lg p-4">
          <ScheduleInput label={t("newTime")} hint={tCompose("timeHint")} value={time} onChange={setTime} />
          <div className="flex flex-wrap gap-2">
            <BigButton onClick={saveTime} disabled={busy || !time}>
              {t("saveTime")}
            </BigButton>
            <BigButton variant="outline" onClick={() => setAsking(null)} disabled={busy}>
              {tCommon("cancel")}
            </BigButton>
          </div>
        </div>
      )}

      {asking === null && buttons.lookFirst && (
        <div className="bg-action-bg flex flex-col gap-3 rounded-lg p-4">
          <p className="text-[15px] leading-relaxed font-semibold">{t("lookFirst")}</p>
          <div className="flex flex-wrap gap-2">
            <BigButton
              disabled={busy}
              aria-label={label(t("isThere"))}
              onClick={() => void send({ action: "mark-posted" })}
            >
              {t("isThere")}
            </BigButton>
            <BigButton
              variant="outline"
              disabled={busy || post.filesDeleted}
              aria-label={label(t("notThere"))}
              onClick={() => setAsking("post-again")}
            >
              {t("notThere")}
            </BigButton>
          </div>
        </div>
      )}

      {asking === null && !buttons.lookFirst && (
        <div className="flex flex-wrap gap-2 empty:hidden">
          {buttons.toAccounts && <BigLink href="/app/accounts">{t("reconnect")}</BigLink>}
          {buttons.newPost && (
            <BigLink href="/app/posts/new" variant="outline">
              {t("newPost")}
            </BigLink>
          )}
          {buttons.postNow && (
            <BigButton
              variant={buttons.toAccounts || target.status === "SCHEDULED" ? "outline" : "default"}
              disabled={busy}
              aria-label={label(t(buttons.postNow))}
              onClick={() =>
                target.status === "SCHEDULED" ? setAsking("post-now") : void send({ action: "post-now" })
              }
            >
              {t(buttons.postNow)}
            </BigButton>
          )}
          {buttons.changeTime && (
            <BigButton
              variant="outline"
              disabled={busy}
              aria-label={label(t(buttons.changeTime))}
              onClick={() => {
                setProblem(null);
                setTime(
                  target.status === "SCHEDULED" && target.scheduledAt ? toLocalInput(new Date(target.scheduledAt)) : "",
                );
                setAsking("time");
              }}
            >
              {t(buttons.changeTime)}
            </BigButton>
          )}
          {buttons.cancel && (
            <BigButton
              variant="outline"
              disabled={busy}
              aria-label={label(t("cancelPost"))}
              onClick={() => setAsking("cancel")}
            >
              {t("cancelPost")}
            </BigButton>
          )}
        </div>
      )}
    </div>
  );
}

/** What is happening, in one line. */
function Explanation({ target }: { target: TargetView }) {
  const t = useTranslations("posts");
  const tCommon = useTranslations("common");
  const when = useWhen();
  const line = "text-muted-foreground text-sm leading-relaxed";
  switch (target.status) {
    case "SCHEDULED":
      return target.scheduledAt && <p className={line}>{t("goesOut", { time: when.time(target.scheduledAt) })}</p>;
    case "QUEUED":
    case "PUBLISHING":
      return target.runAt && isTryingAgain(target) ? (
        <p className={line}>{t("tryingAgain", { time: when.time(target.runAt) })}</p>
      ) : (
        <p className={line}>{t("publishing")}</p>
      );
    case "LIVE":
      return (
        <div className="flex flex-wrap items-center gap-x-4">
          {target.publishedAt && <p className={line}>{t("posted", { time: when.time(target.publishedAt) })}</p>}
          {target.link ? (
            <a href={target.link} target="_blank" rel="noreferrer" className={cn(textLink, "text-sm")}>
              {t("open")}
              <ArrowUpRight className="size-4" aria-hidden="true" />
              <span className="sr-only">
                {" "}
                {target.accountName} {tCommon("newTab")}
              </span>
            </a>
          ) : (
            <p className={line}>{t(target.onlyMe ? "onlyMe" : withoutLink(target.platform))}</p>
          )}
        </div>
      );
    default:
      return null;
  }
}
