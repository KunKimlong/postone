import "server-only";

import { and, desc, eq, gt, inArray } from "drizzle-orm";
import { accessEndsAt, hasAccess, MAX_PLACES } from "@/core/access/access";
import { placesUsed } from "@/core/access/invitations";
import { adminDb, schema } from "@/db";
import { after, DAY, MINUTE } from "@/lib/time";

// What Long sees. adminDb() can't read captions, titles, links or files (db/admin-grants.ts),
// so every query must name its columns.

const LIMIT = 200;

export async function overview() {
  const [worker] = await adminDb()
    .select({ at: schema.heartbeat.at })
    .from(schema.heartbeat)
    .where(eq(schema.heartbeat.name, "worker"));
  return {
    placesUsed: await placesUsed(adminDb()),
    places: MAX_PLACES,
    workerSeenAt: worker?.at ?? null,
    workerRuns: worker ? worker.at > after(new Date(), -3 * MINUTE) : false,
  };
}

export async function listCreators() {
  const { user, workspace } = schema;
  const rows = await adminDb()
    .select({
      workspaceId: workspace.id,
      name: user.name,
      email: user.email,
      role: user.role,
      joinedAt: user.createdAt,
      trialEndsAt: workspace.trialEndsAt,
      paidUntil: workspace.paidUntil,
      deleting: workspace.deletionRequestedAt,
    })
    .from(workspace)
    .innerJoin(user, eq(user.id, workspace.ownerUserId))
    .orderBy(desc(user.createdAt))
    .limit(LIMIT);
  return rows.map((r) => ({ ...r, hasAccess: hasAccess(r), accessEndsAt: accessEndsAt(r) }));
}

export async function listInvitations() {
  const i = schema.invitation;
  const rows = await adminDb()
    .select({
      id: i.id,
      email: i.email,
      role: i.role,
      trialDays: i.trialDays,
      expiresAt: i.expiresAt,
      usedAt: i.usedAt,
      createdAt: i.createdAt,
    })
    .from(i)
    .orderBy(desc(i.createdAt))
    .limit(LIMIT);
  const now = new Date();
  return rows.map((r) => ({
    ...r,
    status: r.usedAt ? ("used" as const) : r.expiresAt > now ? ("open" as const) : ("ended" as const),
  }));
}

/** Posts that failed or wait for the creator. Who, where, when and why. Never what is in the post. */
export async function listProblemPosts() {
  const { postTarget: t, socialAccount: a, workspace: w, user: u } = schema;
  return adminDb()
    .select({
      id: t.id,
      email: u.email,
      platform: a.platform,
      status: t.status,
      reason: t.reason,
      errorCode: t.errorCode,
      scheduledAt: t.scheduledAt,
      updatedAt: t.updatedAt,
    })
    .from(t)
    .innerJoin(a, eq(a.id, t.socialAccountId))
    .innerJoin(w, eq(w.id, t.workspaceId))
    .innerJoin(u, eq(u.id, w.ownerUserId))
    .where(and(inArray(t.status, ["FAILED", "NEEDS_ACTION"]), gt(t.updatedAt, after(new Date(), -30 * DAY))))
    .orderBy(desc(t.updatedAt))
    .limit(LIMIT);
}

export async function listEmailProblems() {
  const e = schema.emailDelivery;
  return adminDb()
    .select({ id: e.id, kind: e.kind, toEmail: e.toEmail, problem: e.problem, createdAt: e.createdAt })
    .from(e)
    .where(and(eq(e.ok, false), gt(e.createdAt, after(new Date(), -30 * DAY))))
    .orderBy(desc(e.createdAt))
    .limit(LIMIT);
}

export async function listPayments() {
  const p = schema.payment;
  return adminDb()
    .select({
      id: p.id,
      payerName: p.payerName,
      amountCents: p.amountCents,
      currency: p.currency,
      khqrReference: p.khqrReference,
      paidUntil: p.paidUntil,
      createdAt: p.createdAt,
    })
    .from(p)
    .orderBy(desc(p.createdAt))
    .limit(LIMIT);
}
