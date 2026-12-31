import type { PostView, TargetView } from "@/lib/api-types";
import { LOOK_FIRST, type Reason } from "@/lib/reasons";

// Which buttons one account of a post gets. The server checks the same again (core/posts/actions.ts).

export type Buttons = {
  /** The post may be there already, so the creator looks in the app before anything else. */
  lookFirst: boolean;
  postNow: "postNow" | "retry" | null;
  changeTime: "changeTime" | "postLater" | null;
  cancel: boolean;
  toAccounts: boolean;
  newPost: boolean;
};

/** Sending the same post again would give the same answer. */
const NEEDS_NEW_POST: Reason[] = [
  "choices",
  "file_problem",
  "content_rejected",
  "tiktok_privacy",
  "file_deleted",
  "expired",
];
const NEEDS_CONNECTION: Reason[] = ["reconnect", "not_connected"];

export function buttonsFor(target: TargetView, post: Pick<PostView, "filesDeleted">): Buttons {
  const { status, reason } = target;
  const scheduled = status === "SCHEDULED";
  const needsYou = status === "NEEDS_ACTION";
  const failed = status === "FAILED";
  const newPost = (needsYou || failed) && reason !== null && NEEDS_NEW_POST.includes(reason);
  const possible = !post.filesDeleted && !newPost;
  const lookFirst = needsYou && reason !== null && LOOK_FIRST.includes(reason);
  return {
    lookFirst,
    postNow: !possible || lookFirst ? null : failed ? "retry" : scheduled || needsYou ? "postNow" : null,
    changeTime: !possible || lookFirst ? null : scheduled ? "changeTime" : needsYou ? "postLater" : null,
    cancel: scheduled || status === "QUEUED" || (needsYou && !lookFirst),
    toAccounts: needsYou && reason !== null && NEEDS_CONNECTION.includes(reason),
    newPost,
  };
}

/** The status can change by itself any moment, so the screen looks again every few seconds. */
export const isMoving = (post: PostView) =>
  post.targets.some((t) => t.status === "QUEUED" || t.status === "PUBLISHING");

/** Waiting in the queue for a time that is still to come means that the last try didn't work. */
export const isTryingAgain = (t: TargetView, now = Date.now()) =>
  t.status === "QUEUED" && t.runAt !== null && Date.parse(t.runAt) > now + 5_000;

/** Newer answers replace older ones, newest post first. The same list again if nothing is new, so nothing is drawn again. */
export function mergePosts(old: PostView[], fresh: PostView[]): PostView[] {
  const byId = new Map(old.map((p) => [p.id, p]));
  if (fresh.every((p) => JSON.stringify(byId.get(p.id)) === JSON.stringify(p))) return old;
  for (const p of fresh) byId.set(p.id, p);
  return [...byId.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
