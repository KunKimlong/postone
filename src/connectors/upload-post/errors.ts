import { NoAnswerError, UploadPostError } from "./client";

// Decide from error_code, never from the message text (Architecture, section 7).

type Group = "failed" | "needs_action";

const KNOWN: Record<string, { reason: string; group: Group }> = {
  missing_api_key: { reason: "The Upload-Post API key is not set on the server.", group: "failed" },
  account_reauth_required: { reason: "Reconnect this account, then try again.", group: "needs_action" },
  account_permission_denied: { reason: "Reconnect this account and allow posting.", group: "needs_action" },
  account_checkpoint_required: {
    reason: "The platform wants you to check this account in its app.",
    group: "needs_action",
  },
  facebook_reconnect_required: { reason: "Reconnect Facebook.", group: "needs_action" },
  tiktok_reconnect_required: { reason: "Reconnect TikTok.", group: "needs_action" },
  daily_cap_reached: { reason: "This account reached its daily limit. Post it later.", group: "needs_action" },
  reached_active_user_cap: { reason: "This account reached its limit. Post it later.", group: "needs_action" },
  platform_unavailable: { reason: "The platform is not answering. Try again in a few minutes.", group: "failed" },
  platform_rate_limited: { reason: "Too many posts right now. Try again in a few minutes.", group: "failed" },
  media_download_failed: { reason: "The file could not be read. Try again.", group: "failed" },
  invalid_video_file: { reason: "The platform can't use this video file.", group: "failed" },
  tiktok_media_rejected: { reason: "TikTok refused this video or photo.", group: "failed" },
  content_rejected: { reason: "The platform refused this post.", group: "failed" },
  tiktok_privacy_unavailable: { reason: "This TikTok privacy choice is not allowed. Choose again.", group: "failed" },
  // "Maybe posted": never try again by ourselves.
  upload_interrupted: {
    reason: "It may have been posted. Look in the app before you post again.",
    group: "needs_action",
  },
  tiktok_publish_failed: {
    reason: "TikTok may still publish it later. Look in TikTok before you post again.",
    group: "needs_action",
  },
  monthly_limit_reached: { reason: "The Upload-Post plan reached its monthly limit.", group: "failed" },
  profile_blocked_by_plan: { reason: "The Upload-Post plan doesn't allow this.", group: "failed" },
};

export function reasonFor(e: unknown): { reason: string; group: Group } {
  if (e instanceof NoAnswerError) return { reason: "Upload-Post did not answer. Try again.", group: "failed" };
  if (e instanceof UploadPostError) {
    if (e.status === 401) return { reason: "Upload-Post refused the API key.", group: "failed" };
    if (e.code && KNOWN[e.code]) return KNOWN[e.code];
    // A new or unknown code: show their message, and never retry by ourselves.
    return { reason: e.message, group: "failed" };
  }
  return { reason: "Something went wrong.", group: "failed" };
}
