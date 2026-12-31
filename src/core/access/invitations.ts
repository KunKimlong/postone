import "server-only";

import { createHash, randomBytes, randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { and, count, eq, gt, isNull, or } from "drizzle-orm";
import { schema, db, type Db, type Tx } from "@/db";
import { after, DAY } from "@/lib/time";
import { ACCESS_GRACE_DAYS, MAX_PLACES, TRIAL_DAYS } from "./access";

// Nobody signs up without an invitation. A link works once, for one email address, for 14 days.

const LINK_DAYS = 14;

export class InvitationError extends Error {
  constructor(readonly key: "invitationInvalid" | "accountExists" | "noPlaces") {
    super(key);
  }
}

/** Only this hash is saved, so a copy of the database can't be used to sign up. */
export const hashCode = (code: string) => createHash("sha256").update(code).digest("hex");
export const cleanEmail = (email: string) => email.trim().toLowerCase();

const isOpen = () => and(isNull(schema.invitation.usedAt), gt(schema.invitation.expiresAt, new Date()));

/**
 * Places in the first launch: everyone with access or in the days after it, and every open invitation.
 * Works with both database logins.
 */
export async function placesUsed(conn: Db | Tx): Promise<number> {
  const now = new Date();
  const w = schema.workspace;
  const graceStart = after(now, -ACCESS_GRACE_DAYS * DAY);
  const [people] = await conn
    .select({ n: count() })
    .from(w)
    .where(
      and(
        isNull(w.deletionRequestedAt),
        or(isNull(w.trialEndsAt), gt(w.trialEndsAt, graceStart), gt(w.paidUntil, graceStart)),
      ),
    );
  const [open] = await conn.select({ n: count() }).from(schema.invitation).where(isOpen());
  return (people?.n ?? 0) + (open?.n ?? 0);
}

/** Returns the code for the link. It is shown once and can't be read again. */
export async function createInvitation(
  conn: Db | Tx,
  input: { email: string; role?: "creator" | "admin"; trialDays?: number },
): Promise<{ id: string; code: string; expiresAt: Date }> {
  const email = cleanEmail(input.email);
  const [exists] = await conn.select({ id: schema.user.id }).from(schema.user).where(eq(schema.user.email, email));
  if (exists) throw new InvitationError("accountExists");

  // A new link replaces an older one for the same person.
  await conn
    .update(schema.invitation)
    .set({ expiresAt: new Date() })
    .where(and(eq(schema.invitation.email, email), isOpen()));
  if ((await placesUsed(conn)) >= MAX_PLACES) throw new InvitationError("noPlaces");

  const code = randomBytes(32).toString("base64url");
  const expiresAt = after(new Date(), LINK_DAYS * DAY);
  const [row] = await conn
    .insert(schema.invitation)
    .values({
      codeHash: hashCode(code),
      email,
      role: input.role ?? "creator",
      trialDays: input.trialDays ?? TRIAL_DAYS,
      expiresAt,
    })
    .returning({ id: schema.invitation.id });
  return { id: row.id, code, expiresAt };
}

export function invitationLink(appUrl: string, code: string): string {
  const link = new URL("/join", appUrl);
  link.searchParams.set("code", code);
  return link.toString();
}

/** The email of an open invitation, or null. */
export async function checkInvitation(code: string): Promise<{ email: string } | null> {
  const [row] = await db()
    .select({ email: schema.invitation.email })
    .from(schema.invitation)
    .where(and(eq(schema.invitation.codeHash, hashCode(code)), isOpen()));
  return row ?? null;
}

const isDuplicate = (e: unknown): boolean =>
  e instanceof Error && ((e as { code?: string }).code === "23505" || isDuplicate(e.cause));

/** Uses the invitation and makes the user, the password and the workspace: all of it, or nothing. */
export async function claimInvitation(input: {
  code: string;
  name: string;
  password: string;
  language: "km" | "en";
}): Promise<{ userId: string; email: string }> {
  if (!(await checkInvitation(input.code))) throw new InvitationError("invitationInvalid");
  const password = await hashPassword(input.password); // slow on purpose, so not inside the transaction

  try {
    return await db().transaction(async (tx) => {
      const now = new Date();
      const userId = randomUUID();
      // Of two people who tap at the same time, only one gets a row back.
      const [invitation] = await tx
        .update(schema.invitation)
        .set({ usedAt: now })
        .where(and(eq(schema.invitation.codeHash, hashCode(input.code)), isOpen()))
        .returning();
      if (!invitation) throw new InvitationError("invitationInvalid");

      const { email, role, trialDays } = invitation;
      await tx.insert(schema.user).values({ id: userId, name: input.name, email, role, language: input.language });
      await tx.update(schema.invitation).set({ usedByUserId: userId }).where(eq(schema.invitation.id, invitation.id));
      await tx
        .insert(schema.account)
        .values({ id: randomUUID(), userId, accountId: userId, providerId: "credential", password });
      await tx
        .insert(schema.workspace)
        .values({ ownerUserId: userId, trialEndsAt: role === "admin" ? null : after(now, trialDays * DAY) });
      return { userId, email };
    });
  } catch (e) {
    if (isDuplicate(e)) throw new InvitationError("accountExists");
    throw e;
  }
}
