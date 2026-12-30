import { ConnectorError, type Failure } from "../types";
import { GoogleError, NoAnswerError } from "./client";

// Decide from the code, never from the message text (Architecture, section 7).
// From developers.google.com, read on 29 December 2026: "Videos: insert", "Errors" and "OAuth 2.0 for Web Server
// Applications".

const temporary = { group: "temporary", reason: "platform_down" } as const;
const reconnect = { group: "connection", reason: "reconnect" } as const;
const checkpoint = { group: "connection", reason: "checkpoint" } as const;
const rejected = { group: "content", reason: "content_rejected" } as const;
const file = { group: "content", reason: "file_problem" } as const;
const ours = { group: "ours", reason: "our_problem" } as const;

const KNOWN: Record<string, Omit<Failure, "code">> = {
  rateLimitExceeded: temporary,
  userRateLimitExceeded: temporary,
  backendError: temporary,
  internalError: temporary,

  // This channel, and the 100 uploads a day that everybody in PostOne shares.
  uploadLimitExceeded: { group: "limit", reason: "daily_limit" },
  quotaExceeded: { group: "limit", reason: "youtube_app_limit" },
  dailyLimitExceeded: { group: "limit", reason: "youtube_app_limit" },

  authError: reconnect,
  authTokenExpired: reconnect,
  expired: reconnect,
  invalidCredentials: reconnect,
  loginRequired: reconnect,
  required: reconnect,
  insufficientPermissions: reconnect,
  invalid_grant: reconnect,
  forbidden: checkpoint, // also when YouTube paused uploads to protect the channel
  youtubeSignupRequired: checkpoint,

  invalidTitle: rejected,
  invalidDescription: rejected,
  invalidVideoMetadata: rejected,
  forbiddenPrivacySetting: rejected,
  uploadTooLarge: file,

  // Our keys, our project or our request. Long must fix it.
  missing_client_key: ours,
  accessNotConfigured: ours, // "YouTube Data API v3" isn't turned on
  invalid_client: ours,
  invalid_request: ours,
  invalid_scope: ours,
  redirect_uri_mismatch: ours,
  unauthorized_client: ours,
  badRequest: ours,
  unexpectedPart: ours,
};

export function failureFor(e: unknown): Failure {
  if (e instanceof ConnectorError) return e.failure;
  if (e instanceof NoAnswerError) return { ...temporary, code: "no_answer" };
  if (e instanceof GoogleError) {
    if (Object.hasOwn(KNOWN, e.code)) return { ...KNOWN[e.code], code: e.code };
    if (e.status >= 500 || e.status === 429) return { ...temporary, code: e.code };
    if (e.status === 401) return { ...reconnect, code: e.code };
    // A new or unknown code: never retry by ourselves. Long sees the code.
    return { group: "unknown", reason: "unknown", code: e.code };
  }
  return { group: "unknown", reason: "unknown" };
}

/** The video arrived, and YouTube says why it can't be used. */
export function failureOfVideo(code: string): Failure {
  if (code === "uploadAborted") return { ...temporary, code };
  if (code.startsWith("uploaderAccount")) return { ...checkpoint, code };
  const bad = ["conversion", "invalidFile", "emptyFile", "tooSmall", "codec", "length"].includes(code);
  return { ...(bad ? file : rejected), code };
}
