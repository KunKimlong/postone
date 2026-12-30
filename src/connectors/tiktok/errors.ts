import { ConnectorError, type Failure } from "../types";
import { NoAnswerError, TikTokError } from "./client";

// Decide from the code, never from the message text (Architecture, section 7).
// From developers.tiktok.com, read on 28 December 2026: "Post a Video Directly", "Query Creator Info",
// "Get Post Status" and "Error Handling" for log in.

const KNOWN: Record<string, Omit<Failure, "code">> = {
  // Temporary: we try again.
  rate_limit_exceeded: { group: "temporary", reason: "platform_down" },
  internal_error: { group: "temporary", reason: "platform_down" },
  internal: { group: "temporary", reason: "platform_down" },
  server_error: { group: "temporary", reason: "platform_down" },
  temporarily_unavailable: { group: "temporary", reason: "platform_down" },

  // Limit reached: the creator chooses a later time.
  spam_risk_too_many_posts: { group: "limit", reason: "daily_limit" },
  reached_active_user_cap: { group: "limit", reason: "tiktok_app_limit" },

  // Connection.
  access_token_invalid: { group: "connection", reason: "reconnect" },
  scope_not_authorized: { group: "connection", reason: "reconnect" },
  invalid_grant: { group: "connection", reason: "reconnect" },
  auth_removed: { group: "connection", reason: "reconnect" },
  spam_risk_user_banned_from_posting: { group: "connection", reason: "checkpoint" },
  unaudited_client_can_only_post_to_private_accounts: { group: "connection", reason: "tiktok_not_approved" },

  // Content: the same post would be refused again.
  duration_check_failed: { group: "content", reason: "file_problem" },
  file_format_check_failed: { group: "content", reason: "file_problem" },
  frame_rate_check_failed: { group: "content", reason: "file_problem" },
  picture_size_check_failed: { group: "content", reason: "file_problem" },
  spam_risk: { group: "content", reason: "content_rejected" },
  spam_risk_text: { group: "content", reason: "content_rejected" },
  privacy_level_option_mismatch: { group: "content", reason: "tiktok_privacy" },

  // Our keys or our request. Long must fix it.
  missing_client_key: { group: "ours", reason: "our_problem" },
  invalid_client: { group: "ours", reason: "our_problem" },
  invalid_request: { group: "ours", reason: "our_problem" },
  invalid_scope: { group: "ours", reason: "our_problem" },
  unauthorized_client: { group: "ours", reason: "our_problem" },
  invalid_param: { group: "ours", reason: "our_problem" },
};

export function failureFor(e: unknown): Failure {
  if (e instanceof ConnectorError) return e.failure;
  if (e instanceof NoAnswerError) return { group: "temporary", reason: "platform_down", code: "no_answer" };
  if (e instanceof TikTokError) {
    if (Object.hasOwn(KNOWN, e.code)) return { ...KNOWN[e.code], code: e.code };
    if (e.status >= 500 || e.status === 429) return { group: "temporary", reason: "platform_down", code: e.code };
    // A new or unknown code: never retry by ourselves. Long sees the code.
    return { group: "unknown", reason: "unknown", code: e.code };
  }
  return { group: "unknown", reason: "unknown" };
}
