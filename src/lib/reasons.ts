// Why a post needs the creator or failed. Our own codes: the words are in messages/*.json under "reasons".

export const REASONS = [
  // NEEDS_ACTION
  "reconnect", // connect the account again
  "checkpoint", // the platform wants a check in its own app
  "not_connected", // disconnected by the creator
  "daily_limit",
  "too_late", // more than 1 hour late, so we ask first
  "access_ended", // the trial or paid time is over
  "maybe_posted", // look in the app before posting again
  "no_clear_answer",
  "in_tiktok_app", // a draft in TikTok
  "tiktok_not_approved", // before TikTok's audit: only private accounts and "Only me"
  "tiktok_app_limit", // before the audit: only 5 people a day can post through PostOne
  "youtube_app_limit", // everybody in PostOne shares 100 YouTube uploads a day
  "choices", // the choices don't fit the account any more
  // FAILED
  "platform_down", // also after our own retries
  "file_problem",
  "content_rejected",
  "tiktok_privacy",
  "our_problem",
  "file_deleted",
  "expired", // needed the creator for 30 days
  "unknown",
] as const;

export type Reason = (typeof REASONS)[number];

/** Posting again could make a second post, so the screen asks "did you look?" first. */
export const LOOK_FIRST: readonly string[] = ["maybe_posted", "no_clear_answer", "in_tiktok_app"] satisfies Reason[];
