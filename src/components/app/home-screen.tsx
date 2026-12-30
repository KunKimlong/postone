"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ArrowRight, LayoutGrid, List, TriangleAlert } from "lucide-react";
import { cn } from "cn";
import { BigLink, textLink } from "@/components/actions";
import { AccountStatus, PostStatus } from "@/components/badges";
import { KIND_ICONS } from "@/components/kind-icons";
import { LoadFailed, LoadingRows } from "@/components/load-state";
import { PlatformLogo } from "@/components/platform-logo";
import { panel, Screen, Section } from "@/components/section";
import type { AccountsAnswer, PostsAnswer, PostView, SummaryAnswer, TargetStatus, TargetView } from "@/lib/api-types";
import { isMoving } from "@/lib/post-actions";
import { useLoad, type Loaded } from "@/lib/use-load";
import { usePostView } from "@/lib/use-post-view";
import { useWhen } from "@/lib/use-when";

const LOOK_AGAIN_MS = 5_000;
const SHOWN = 9;

export function HomeScreen({ name }: { name: string }) {
  const t = useTranslations("home");
  const summary = useLoad<SummaryAnswer>("/api/summary");
  const posts = useLoad<PostsAnswer>("/api/posts");
  const moving = posts.state.status === "ready" ? posts.state.data.posts.filter(isMoving) : [];

  const isPosting = moving.length > 0;
  const { reload: reloadPosts } = posts;
  const { reload: reloadSummary } = summary;
  useEffect(() => {
    if (!isPosting) return;
    const timer = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      void reloadPosts();
      void reloadSummary();
    }, LOOK_AGAIN_MS);
    return () => clearInterval(timer);
  }, [isPosting, reloadPosts, reloadSummary]);

  return (
    <Screen title={t("title", { name })} sub={<Numbers state={summary.state} />} wide>
      <NeedYou state={summary.state} onRetry={summary.reload} />
      <Start />
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_19rem]">
        <Recent state={posts.state} onRetry={posts.reload} />
        <div className="grid items-start gap-6 lg:grid-cols-2 xl:grid-cols-1">
          <InProgress posts={moving} />
          <Accounts />
        </div>
      </div>
    </Screen>
  );
}

function Numbers({ state }: { state: Loaded<SummaryAnswer> }) {
  const t = useTranslations("home");
  return (
    <dl aria-label={t("summary")} className="flex flex-wrap gap-x-6 gap-y-1">
      {(["scheduled", "postedThisWeek"] as const).map((key) => (
        <div key={key} className="flex gap-1.5">
          <dt>{t(key)}:</dt>
          <dd className="text-foreground font-bold tabular-nums">{state.status === "ready" ? state.data[key] : "–"}</dd>
        </div>
      ))}
    </dl>
  );
}

function NeedYou({ state, onRetry }: { state: Loaded<SummaryAnswer>; onRetry: () => void }) {
  const t = useTranslations("home");
  if (state.status === "error") return <LoadFailed problem={state.problem} onRetry={onRetry} />;
  const look = state.status === "ready" ? state.data.needYou + state.data.failed : 0;
  if (!look) return null;
  return (
    <Link
      href="/app/posts"
      className="bg-action-bg text-action focus-visible:ring-ring flex min-h-12 items-center gap-3 rounded-2xl px-4 py-3 text-[15px] leading-snug font-semibold outline-none focus-visible:ring-2"
    >
      <TriangleAlert className="size-5 shrink-0" aria-hidden="true" />
      <span className="flex-1">{t("look", { count: look })}</span>
      <ArrowRight className="size-5 shrink-0" aria-hidden="true" />
    </Link>
  );
}

/** What a creator comes here for. */
function Start() {
  const t = useTranslations("compose");
  return (
    <section aria-label={t("step1")} className="flex flex-col gap-3">
      <h2 className="text-[17px] leading-snug font-bold">{t("step1")}</h2>
      <ul className="grid grid-cols-3 gap-3 sm:gap-5">
        {(["video", "photo", "text"] as const).map((kind) => (
          <li key={kind}>
            <Link
              href={`/app/posts/new?kind=${kind}`}
              className={cn(
                panel,
                "hover:bg-secondary focus-visible:ring-ring flex h-full flex-col items-center gap-2 p-3 text-center text-[15px] leading-snug font-semibold outline-none focus-visible:ring-2 sm:flex-row sm:gap-4 sm:p-4 sm:text-left",
              )}
            >
              <KindCircle kind={kind} />
              {t(kind)}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function KindCircle({ kind, large = false }: { kind: PostView["kind"]; large?: boolean }) {
  const Icon = KIND_ICONS[kind];
  return (
    <span
      className={cn(
        "bg-secondary text-primary grid shrink-0 place-items-center rounded-full",
        large ? "size-16" : "size-12",
      )}
    >
      <Icon className={large ? "size-7" : "size-5"} aria-hidden="true" />
    </span>
  );
}

function Recent({ state, onRetry }: { state: Loaded<PostsAnswer>; onRetry: () => void }) {
  const t = useTranslations("home");
  const [view, setView] = usePostView();
  const posts = state.status === "ready" ? state.data.posts.slice(0, SHOWN) : [];
  return (
    <section aria-label={t("recent")} className="flex min-w-0 flex-col gap-4">
      <div className="flex min-h-11 flex-wrap items-center gap-x-5 gap-y-2">
        <h2 className="mr-auto text-[17px] leading-snug font-bold">{t("recent")}</h2>
        {posts.length > 0 && (
          <>
            <Link href="/app/posts" className={textLink}>
              {t("allPosts")}
            </Link>
            <div role="group" aria-label={t("view")} className="hidden gap-2 sm:flex">
              {(
                [
                  ["list", "viewList", List],
                  ["grid", "viewGrid", LayoutGrid],
                ] as const
              ).map(([mode, label, Icon]) => (
                <button
                  key={mode}
                  type="button"
                  aria-label={t(label)}
                  aria-pressed={view === mode}
                  onClick={() => setView(mode)}
                  className={cn(
                    "focus-visible:ring-ring grid size-11 place-items-center rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-offset-2",
                    view === mode
                      ? "bg-primary text-primary-foreground"
                      : "bg-card text-muted-foreground hover:bg-secondary",
                  )}
                >
                  <Icon className="size-5" strokeWidth={2.25} aria-hidden="true" />
                </button>
              ))}
            </div>
          </>
        )}
      </div>
      {state.status === "loading" && <LoadingRows />}
      {state.status === "error" && <LoadFailed problem={state.problem} onRetry={onRetry} />}
      {state.status === "ready" && posts.length === 0 && (
        <p className={cn(panel, "text-muted-foreground p-5 text-[15px] leading-relaxed")}>{t("noPosts")}</p>
      )}
      {posts.length > 0 && (
        <ul className={cn("grid", view === "grid" ? "gap-4 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3" : "gap-3")}>
          {posts.map((post) => (
            <RecentPost key={post.id} post={post} card={view === "grid"} />
          ))}
        </ul>
      )}
    </section>
  );
}

function useTitle() {
  const t = useTranslations("posts");
  return (post: PostView) => post.targets.find((x) => x.title)?.title || post.caption || t("noText");
}

function RecentPost({ post, card }: { post: PostView; card: boolean }) {
  const tCompose = useTranslations("compose");
  const titleOf = useTitle();
  const when = useWhen();
  const kind = post.kind === "photo" ? tCompose("photoCount", { count: post.mediaCount }) : tCompose(post.kind);
  return (
    // The link covers the whole card.
    <li
      className={cn(
        panel,
        // A phone shows four, so the rest of the screen is not far down.
        "max-sm:nth-[n+5]:hidden",
        "hover:bg-secondary/50 has-focus-visible:ring-ring relative flex min-w-0 has-focus-visible:ring-2",
        card ? "flex-col gap-4 p-4" : "flex-wrap items-center gap-x-4 gap-y-3 p-3 sm:px-4",
      )}
    >
      <div className={card ? "flex items-end justify-between gap-3" : "contents"}>
        <KindCircle kind={post.kind} large={card} />
        {card && <span className="text-muted-foreground text-sm">{kind}</span>}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <Link
          href="/app/posts"
          className="line-clamp-1 text-[15px] leading-relaxed font-semibold break-all outline-none after:absolute after:inset-0"
        >
          {titleOf(post)}
        </Link>
        <p className="text-muted-foreground text-sm">
          {!card && `${kind} · `}
          <time dateTime={post.createdAt}>{when.time(post.createdAt)}</time>
        </p>
      </div>
      <Statuses post={post} />
    </li>
  );
}

/** Accounts with the same status are together, so three times "Posted" is written once. */
function Statuses({ post }: { post: PostView }) {
  const statusOf = (x: TargetView): TargetStatus => (x.status === "QUEUED" ? "PUBLISHING" : x.status);
  const statuses = [...new Set(post.targets.map(statusOf))];
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-2">
      {statuses.map((status) => (
        <li key={status} className="flex flex-wrap items-center gap-2">
          <span className="flex gap-1">
            {post.targets
              .filter((x) => statusOf(x) === status)
              .map((x) => (
                <PlatformLogo key={x.id} platform={x.platform} size="sm" named />
              ))}
          </span>
          <PostStatus status={status} />
        </li>
      ))}
    </ul>
  );
}

/** Posts that are going out now, with how many of their accounts are finished. */
function InProgress({ posts }: { posts: PostView[] }) {
  const t = useTranslations("home");
  const titleOf = useTitle();
  return (
    <Section title={t("inProgress")}>
      {posts.length === 0 ? (
        <p className="text-muted-foreground text-[15px] leading-relaxed">{t("nothingMoving")}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {posts.map((post) => {
            const waiting: TargetStatus[] = ["SCHEDULED", "QUEUED", "PUBLISHING"];
            const total = post.targets.length;
            const done = post.targets.filter((x) => !waiting.includes(x.status)).length;
            return (
              <li key={post.id} className="bg-background flex items-center gap-3 rounded-2xl p-3">
                <KindCircle kind={post.kind} />
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <p className="line-clamp-1 text-[15px] font-semibold break-all">{titleOf(post)}</p>
                  <p className="text-muted-foreground text-sm leading-snug">{t("done", { done, total })}</p>
                  {/* The line above says the same in words. */}
                  <span aria-hidden="true" className="bg-chart-4 mt-1 h-2 overflow-hidden rounded-full">
                    <span className="bg-primary block h-full" style={{ width: `${(done / total) * 100}%` }} />
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}

function Accounts() {
  const t = useTranslations("home");
  const { state, reload } = useLoad<AccountsAnswer>("/api/accounts");
  const accounts =
    state.status === "ready" ? state.data.accounts.filter((a) => a.inUse && a.status !== "DISCONNECTED") : [];
  return (
    <Section
      title={t("health")}
      aside={
        accounts.length > 0 && (
          <Link href="/app/accounts" className={`${textLink} -my-2`}>
            {t("manage")}
          </Link>
        )
      }
    >
      {state.status === "loading" && <LoadingRows />}
      {state.status === "error" && <LoadFailed problem={state.problem} onRetry={reload} />}
      {state.status === "ready" && accounts.length === 0 && (
        <div className="flex flex-col items-start gap-3">
          <p className="text-[15px] leading-relaxed">{t("noAccounts")}</p>
          <BigLink href="/app/accounts">{t("connect")}</BigLink>
        </div>
      )}
      {accounts.length > 0 && (
        <ul className="flex flex-col gap-3">
          {accounts.map((a) => (
            <li key={a.id} className="flex items-center gap-3">
              <PlatformLogo platform={a.platform} named />
              <span className="flex min-w-0 flex-1 flex-col items-start gap-1 leading-snug">
                <span className="text-[15px] font-semibold break-words">{a.name}</span>
                <AccountStatus account={a} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
