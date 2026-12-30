import type { schema } from "@/db";

// Who may post. A creator has access during the trial, or while paid.

export const TRIAL_DAYS = 14;
/** The first launch takes at most 25 people (Launch Plan, section 7). */
export const MAX_PLACES = 25;
/** After access ends, the connections stay this long, so that a payment checked by hand isn't too late. */
export const ACCESS_GRACE_DAYS = 3;

type Dates = Pick<typeof schema.workspace.$inferSelect, "trialEndsAt" | "paidUntil">;

/** The later of the two dates. Null: no limit (Long's own workspace has no trial end). */
export function accessEndsAt({ trialEndsAt, paidUntil }: Dates): Date | null {
  if (trialEndsAt === null) return null;
  return paidUntil && paidUntil > trialEndsAt ? paidUntil : trialEndsAt;
}

export function hasAccess(workspace: Dates, now = new Date()): boolean {
  const end = accessEndsAt(workspace);
  return end === null || end > now;
}
