import { ConnectorError, type Failure } from "../types";
import { FacebookError, NoAnswerError } from "./client";

// Decide from the numbers, never from the message text (Architecture, section 7).
// From developers.facebook.com, read on 29 December 2026: "Handling Errors", "Reels Publishing" and "Page Photos".

type Known = Omit<Failure, "code">;
const temporary: Known = { group: "temporary", reason: "platform_down" };
const reconnect: Known = { group: "connection", reason: "reconnect" };
const checkpoint: Known = { group: "connection", reason: "checkpoint" };
const rejected: Known = { group: "content", reason: "content_rejected" };
const file: Known = { group: "content", reason: "file_problem" };
const ours: Known = { group: "ours", reason: "our_problem" };

const FILE = [324, 1363040, 1363127, 1363128, 1363129]; // photo, and shape, size, length and frame rate of a Reel
const BUSY = [1, 2, 4, 17, 32, 341, 613, 80001];

function known({ status, code, subcode, label }: FacebookError): Known | null {
  if (label === "missing_app_id") return ours;
  if (FILE.includes(subcode) || FILE.includes(code)) return file;
  if (code === 190 || code === 102) return [459, 464].includes(subcode) ? checkpoint : reconnect;
  if (code === 10 || (code >= 200 && code <= 299)) return reconnect; // a permission was taken away
  if (code === 368) return checkpoint; // blocked for a while by Facebook
  if (code === 506 || code === 1609005) return rejected; // the same post twice in a row, or a bad link
  if (code === 100 || code === 101 || code === 104) return ours; // our request, our app or our secret
  if (BUSY.includes(code) || status >= 500 || status === 429) return temporary;
  return null;
}

export function failureFor(e: unknown): Failure {
  if (e instanceof ConnectorError) return e.failure;
  if (e instanceof NoAnswerError) return { ...temporary, code: "no_answer" };
  if (e instanceof FacebookError) {
    // A new or unknown code: never retry by ourselves. Long sees the code.
    return { ...(known(e) ?? { group: "unknown", reason: "unknown" }), code: e.label };
  }
  return { group: "unknown", reason: "unknown" };
}

/**
 * For the one call that makes the post public. "Something went wrong" (1 and 2), a server error or no answer
 * don't prove that nothing was posted.
 */
export function isCertain(e: unknown): boolean {
  return e instanceof FacebookError && e.status < 500 && e.code > 2;
}
