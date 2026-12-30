import "server-only";

import { and, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { createInvitation, InvitationError, invitationLink } from "@/core/access/invitations";
import { sendEmail } from "@/core/email";
import { adminDb, schema, type Tx } from "@/db";
import { after, DAY } from "@/lib/time";
import { env } from "@/server/env";

// What Long can change. Always through adminDb(), and always written down in admin_log (IDs only).

export class AdminError extends Error {
  constructor(readonly key: string) {
    super(key);
  }
}

function read<T>(shape: z.ZodType<T>, input: unknown): T {
  const r = shape.safeParse(input);
  if (!r.success) throw new AdminError("checkForm");
  return r.data;
}

/** The end of that day in Phnom Penh, so the last day is a full day. */
const endOfDay = z.iso.date().transform((d) => new Date(`${d}T23:59:59+07:00`));
const futureDay = endOfDay.refine((d) => d > new Date() && d < after(new Date(), 800 * DAY));

const writeLog = (tx: Tx, actorUserId: string, action: string, details: Record<string, string | number>) =>
  tx.insert(schema.adminLog).values({ actorUserId, action, details });

const workspaceId = (id: string) => read(z.uuid(), id);

const invitationShape = z.object({
  email: z.email().max(200),
  trialDays: z.number().int().min(1).max(365),
  language: z.enum(["km", "en"]),
});

export async function inviteCreator(actorUserId: string, input: unknown) {
  const { email, trialDays, language } = read(invitationShape, input);
  let made: Awaited<ReturnType<typeof createInvitation>>;
  try {
    made = await adminDb().transaction(async (tx) => {
      const invitation = await createInvitation(tx, { email, trialDays });
      await writeLog(tx, actorUserId, "invite", { invitationId: invitation.id, trialDays });
      return invitation;
    });
  } catch (e) {
    if (e instanceof InvitationError) throw new AdminError(e.key);
    throw e;
  }
  const link = invitationLink(env().APP_URL, made.code);
  const emailed = await sendEmail("invitation", email, language, { link });
  return { link, emailed, expiresAt: made.expiresAt.toISOString() };
}

export async function cancelInvitation(actorUserId: string, id: string) {
  const invitationId = read(z.uuid(), id);
  await adminDb().transaction(async (tx) => {
    const [row] = await tx
      .update(schema.invitation)
      .set({ expiresAt: new Date() })
      .where(and(eq(schema.invitation.id, invitationId), isNull(schema.invitation.usedAt)))
      .returning({ id: schema.invitation.id });
    if (!row) throw new AdminError("notFound");
    await writeLog(tx, actorUserId, "cancel-invitation", { invitationId });
  });
}

export async function extendTrial(actorUserId: string, id: string, input: unknown) {
  const { until } = read(z.object({ until: futureDay }), input);
  await adminDb().transaction(async (tx) => {
    const [row] = await tx
      .update(schema.workspace)
      .set({ trialEndsAt: until, accessEndedAt: null, trialReminderAt: null })
      // Without a trial end there is no limit (Long's own workspace), so there is nothing to extend.
      .where(and(eq(schema.workspace.id, workspaceId(id)), isNotNull(schema.workspace.trialEndsAt)))
      .returning({ id: schema.workspace.id });
    if (!row) throw new AdminError("notFound");
    await writeLog(tx, actorUserId, "extend-trial", { workspaceId: id, until: until.toISOString() });
  });
}

const paymentShape = z.object({
  amount: z.number().min(0.01).max(10_000),
  reference: z.string().trim().min(1).max(100),
  paidUntil: futureDay,
});

/** Long has seen the money in the bank app. This only writes it down and opens the access. */
export async function recordPayment(actorUserId: string, id: string, input: unknown) {
  const { amount, reference, paidUntil } = read(paymentShape, input);
  const { payment, workspace, user } = schema;
  await adminDb().transaction(async (tx) => {
    const [owner] = await tx
      .select({ name: user.name })
      .from(workspace)
      .innerJoin(user, eq(user.id, workspace.ownerUserId))
      .where(eq(workspace.id, workspaceId(id)));
    if (!owner) throw new AdminError("notFound");
    // The same bank reference twice is one payment that was typed in twice, also when tapped twice.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${reference}))`);
    const [twice] = await tx.select({ id: payment.id }).from(payment).where(eq(payment.khqrReference, reference));
    if (twice) throw new AdminError("paymentTwice");

    const [row] = await tx
      .insert(payment)
      .values({
        workspaceId: id,
        payerName: owner.name,
        amountCents: Math.round(amount * 100),
        khqrReference: reference,
        paidUntil,
        recordedByUserId: actorUserId,
      })
      .returning({ id: payment.id });
    await tx.update(workspace).set({ paidUntil, accessEndedAt: null }).where(eq(workspace.id, id));
    await writeLog(tx, actorUserId, "record-payment", {
      workspaceId: id,
      paymentId: row.id,
      paidUntil: paidUntil.toISOString(),
    });
  });
}
