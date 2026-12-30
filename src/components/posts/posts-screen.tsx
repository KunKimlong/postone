"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { CircleCheck } from "lucide-react";
import { BigButton, BigLink, textLink } from "@/components/actions";
import { LoadFailed, LoadingRows } from "@/components/load-state";
import { ProblemAlert } from "@/components/problems";
import { Screen } from "@/components/section";
import { api, problemOf } from "@/lib/api";
import type { PostsAnswer, PostView } from "@/lib/api-types";
import { isMoving, mergePosts } from "@/lib/post-actions";
import type { Problem } from "@/platforms";
import { PostCard } from "./post-card";

const LOOK_AGAIN_MS = 5_000;

/** `words`: only the posts with these words. Empty: all posts. */
export function PostsScreen({ saved, words }: { saved: "now" | "later" | null; words: string }) {
  const t = useTranslations("posts");
  const [posts, setPosts] = useState<PostView[] | null>(null);
  const [nextBefore, setNextBefore] = useState<string | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const shown = useRef<PostView[]>([]);
  useEffect(() => {
    shown.current = posts ?? [];
  }, [posts]);

  const refresh = useCallback(async () => {
    try {
      const page = await api<PostsAnswer>(`/api/posts?q=${encodeURIComponent(words)}`);
      // Older posts that are on the screen and still moving are not on the first page.
      const onPage = new Set(page.posts.map((p) => p.id));
      const older = shown.current.filter((p) => isMoving(p) && !onPage.has(p.id));
      const again = await Promise.all(older.map((p) => api<{ post: PostView }>(`/api/posts/${p.id}`)));
      if (!shown.current.length) setNextBefore(page.nextBefore);
      setPosts((old) => mergePosts(old ?? [], [...page.posts, ...again.map((a) => a.post)]));
      setProblem(null);
    } catch (e) {
      setProblem(problemOf(e));
    }
  }, [words]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the state changes only after the answer
    void refresh();
    const onReturn = () => document.visibilityState === "visible" && void refresh();
    document.addEventListener("visibilitychange", onReturn);
    return () => document.removeEventListener("visibilitychange", onReturn);
  }, [refresh]);

  const moving = posts?.some(isMoving) ?? false;
  useEffect(() => {
    if (!moving) return;
    // The next look starts after the last one ended, so slow answers don't pile up.
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    const next = () => {
      timer = setTimeout(async () => {
        if (document.visibilityState === "visible") await refresh();
        if (!stopped) next();
      }, LOOK_AGAIN_MS);
    };
    next();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [moving, refresh]);

  async function more() {
    if (!nextBefore) return;
    setLoadingMore(true);
    try {
      const page = await api<PostsAnswer>(
        `/api/posts?before=${encodeURIComponent(nextBefore)}&q=${encodeURIComponent(words)}`,
      );
      setPosts((old) => mergePosts(old ?? [], page.posts));
      setNextBefore(page.nextBefore);
      setProblem(null);
    } catch (e) {
      setProblem(problemOf(e));
    }
    setLoadingMore(false);
  }

  return (
    <Screen
      title={t("title")}
      wide
      sub={
        words && (
          <span className="flex flex-wrap items-center gap-x-4">
            <span className="break-all">{t("results", { words })}</span>
            <Link href="/app/posts" className={textLink}>
              {t("showAllPosts")}
            </Link>
          </span>
        )
      }
    >
      {saved && (
        <p
          role="status"
          className="bg-live-bg text-live flex items-center gap-2 rounded-lg px-4 py-3 text-[15px] leading-relaxed font-semibold"
        >
          <CircleCheck className="size-5 shrink-0" aria-hidden="true" />
          {t(saved === "now" ? "savedNow" : "savedLater")}
        </p>
      )}
      {posts === null ? (
        problem ? (
          <LoadFailed problem={problem} onRetry={refresh} />
        ) : (
          <LoadingRows rows={4} />
        )
      ) : (
        <>
          <ProblemAlert problem={problem} />
          {posts.length === 0 && words && <p className="text-[15px]">{t("noResults")}</p>}
          {posts.length === 0 && !words && (
            <div className="flex flex-col items-start gap-3">
              <p className="text-[15px]">{t("none")}</p>
              <BigLink href="/app/posts/new">{t("newPost")}</BigLink>
            </div>
          )}
          <ul className="flex flex-col gap-4">
            {posts.map((post) => (
              <li key={post.id}>
                <PostCard post={post} refresh={refresh} />
              </li>
            ))}
          </ul>
          {nextBefore && (
            <BigButton variant="outline" onClick={more} disabled={loadingMore} className="self-center">
              {t("more")}
            </BigButton>
          )}
        </>
      )}
    </Screen>
  );
}
