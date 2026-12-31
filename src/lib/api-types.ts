import type { Reason } from "@/lib/reasons";
import type { MediaInfo, Platform, PostingOptions, PostKind, Problem, Target } from "@/platforms";

// What PostOne's own API sends and takes. Used by the screens and by the API routes.
// Every call needs the header "x-postone: 1" (lib/api.ts adds it). Times are ISO text in UTC.
// An error answers { error: Problem }, shown with the words in messages/*.json under "problems".

export type TargetStatus = "SCHEDULED" | "QUEUED" | "PUBLISHING" | "LIVE" | "NEEDS_ACTION" | "FAILED" | "CANCELED";

/** GET /api/accounts */
export type AccountsAnswer = {
  /** What can be connected now. The others come later, or the server has no keys. */
  connectable: Platform[];
  /** TikTok hasn't approved PostOne yet: posts are private. */
  tiktokOnlyPrivate: boolean;
  testMode: boolean;
  accounts: AccountView[];
};
export type AccountView = {
  id: string;
  platform: Platform;
  name: string;
  status: "CONNECTED" | "NEEDS_RECONNECT" | "DISCONNECTED";
  /** Only Facebook Pages can be connected but not in use. */
  inUse: boolean;
};

// POST   /api/accounts/connect       { platform }               -> { url }  the platform's own page
//        It comes back to /api/connect/[platform], which opens /app/accounts?connected=1 or ?problem=<key>
// POST   /api/accounts/connect/telegram { token, chat }      -> { ok: true }  the creator's own bot
// PATCH  /api/accounts/[id]          { inUse: boolean }         -> { ok: true }
// DELETE /api/accounts/[id]          disconnect                 -> { ok: true }
/** GET /api/accounts/[id]/options: what this account allows now (TikTok's privacy choices). */
export type AccountOptionsAnswer = PostingOptions;

/** POST /api/media: start an upload. `parts` parts of `partBytes`; the last one can be smaller. */
export type StartUploadInput = {
  kind: "video" | "photo";
  mimeType: string;
  sizeBytes: number;
  width: number;
  height: number;
  seconds?: number; // videos only
};
export type StartUploadAnswer = { mediaId: string; partBytes: number; parts: number };
// GET    /api/media/[id]/parts                 -> { done: number[] }     parts that already arrived
// POST   /api/media/[id]/parts { numbers }     -> { links: { [partNumber]: url } }   PUT the bytes there
// POST   /api/media/[id]/finish                -> { ok: true }           checks the real size and type
// DELETE /api/media/[id]                       -> { ok: true }           not used by any post

/** POST /api/posts */
export type NewPostInput = {
  id: string; // a UUID made once per form, so sending twice saves one post
  kind: PostKind;
  caption: string;
  mediaIds: string[];
  targets: { accountId: string; target: Target }[];
  scheduledAt: string | null; // null: post now
};
export type NewPostAnswer = { postId: string };
/** 422 when a rule isn't met. Nothing was saved. The key is the accountId. */
export type NewPostProblems = { error: Problem; targets: Record<string, Problem[]> };

/** GET /api/posts?before=<createdAt>&q=<words> and GET /api/posts/[id] ({ post }) */
export type PostsAnswer = { posts: PostView[]; nextBefore: string | null };
export type PostView = {
  id: string;
  kind: PostKind;
  caption: string;
  createdAt: string;
  mediaCount: number;
  video?: MediaInfo["video"];
  filesDeleted: boolean; // 7 days after everything finished: Retry is no longer possible
  targets: TargetView[];
};
export type TargetView = {
  id: string;
  accountId: string;
  platform: Platform;
  accountName: string;
  title?: string; // YouTube
  status: TargetStatus;
  reason: Reason | null;
  link: string | null; // LIVE without a link: "Posted, link coming"
  onlyMe: boolean; // a private TikTok post: TikTok never gives a link
  scheduledAt: string | null;
  runAt: string | null;
  publishedAt: string | null;
};

/** POST /api/targets/[id] -> { ok: true }. 409 when the status changed in the meantime. */
export type TargetAction =
  | { action: "post-now" } // FAILED, NEEDS_ACTION or SCHEDULED. For LOOK_FIRST reasons, ask "did you look?" first
  | { action: "reschedule"; at: string } // SCHEDULED or NEEDS_ACTION (not LOOK_FIRST)
  | { action: "cancel" } // SCHEDULED, QUEUED or NEEDS_ACTION
  | { action: "mark-posted" }; // NEEDS_ACTION with a LOOK_FIRST reason: the creator saw it in the app

/** GET /api/summary: the start screen. */
export type SummaryAnswer = {
  scheduled: number;
  postedThisWeek: number;
  needYou: number; // NEEDS_ACTION
  failed: number; // FAILED in the last 7 days
};

/** GET /api/apps: apps that may read this creator's posts (MCP). */
export type AppsAnswer = {
  /** What the creator gives to the app. Null: this server has no https. */
  address: string | null;
  onlyThisComputer: boolean;
  apps: { id: string; name: string; site: string | null; since: string }[];
};
// DELETE /api/apps/[id]              the app can't read any more -> { ok: true }

/** GET /api/me */
export type MeAnswer = {
  name: string;
  email: string;
  language: "km" | "en";
  isAdmin: boolean;
  /** null: no limit. */
  accessEndsAt: string | null;
  hasAccess: boolean;
  paid: boolean;
};
// PATCH  /api/me { language }   -> { ok: true } and sets the cookie "language"
// DELETE /api/me { password }   -> { ok: true }  "Delete my account"
