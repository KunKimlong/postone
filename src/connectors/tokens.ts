import "server-only";

import { and, eq, ne } from "drizzle-orm";
import { db, schema, type Tx } from "@/db";
import { after, MINUTE } from "@/lib/time";
import { seal, unseal } from "@/server/seal";
import { ConnectorError, type Tokens } from "./types";

// The permissions that creators gave us. They are locked (sealed) in the database.

const { accountToken, socialAccount } = schema;
const purpose = (accountId: string) => `token:${accountId}`; // a row copied to another account can't be opened

const sealed = (accountId: string, t: Tokens) => ({
  accessSealed: seal(purpose(accountId), t.access),
  refreshSealed: seal(purpose(accountId), t.refresh),
  accessEndsAt: t.accessEndsAt,
  refreshEndsAt: t.refreshEndsAt,
  updatedAt: new Date(),
});

export async function saveTokens(tx: Tx, accountId: string, tokens: Tokens): Promise<void> {
  const row = sealed(accountId, tokens);
  await tx
    .insert(accountToken)
    .values({ accountId, ...row })
    .onConflictDoUpdate({ target: accountToken.accountId, set: row });
}

export async function forgetTokens(accountId: string): Promise<void> {
  await db().delete(accountToken).where(eq(accountToken.accountId, accountId));
}

/** What takes the permission back at the platform. Null when there is none, or it can't be opened any more. */
export async function savedRefresh(accountId: string): Promise<string | null> {
  const [row] = await db().select().from(accountToken).where(eq(accountToken.accountId, accountId));
  return row ? unseal(purpose(accountId), row.refreshSealed) : null;
}

/** One log in can bring several accounts (Facebook Pages). True while another one of this creator still needs it. */
export async function isShared(accountId: string, refresh: string): Promise<boolean> {
  const [own] = await db().select().from(socialAccount).where(eq(socialAccount.id, accountId));
  if (!own) return false;
  const others = await db()
    .select({ token: accountToken })
    .from(accountToken)
    .innerJoin(socialAccount, eq(socialAccount.id, accountToken.accountId))
    .where(
      and(
        eq(socialAccount.workspaceId, own.workspaceId),
        eq(socialAccount.platform, own.platform),
        ne(socialAccount.id, accountId),
      ),
    );
  return others.some(({ token }) => unseal(purpose(token.accountId), token.refreshSealed) === refresh);
}

const mustReconnect = (code: string) => new ConnectorError({ group: "connection", reason: "reconnect", code });

/**
 * An access token that still works. TikTok's lasts 2 hours, Google's 1. At TikTok, getting a new one also replaces
 * the refresh token and makes the old one useless, so only one process may do it at a time: the others wait and use the new one.
 */
export async function accessToken(accountId: string, renew: (refresh: string) => Promise<Tokens>): Promise<string> {
  return db().transaction(async (tx) => {
    const [row] = await tx.select().from(accountToken).where(eq(accountToken.accountId, accountId)).for("update");
    if (!row) throw mustReconnect("no_token");
    const now = new Date();
    if (row.accessEndsAt > after(now, 5 * MINUTE)) {
      const access = unseal(purpose(accountId), row.accessSealed);
      if (access) return access;
    }
    const refresh = unseal(purpose(accountId), row.refreshSealed);
    if (!refresh || row.refreshEndsAt <= now) throw mustReconnect("token_expired");
    const tokens = await renew(refresh);
    await tx.update(accountToken).set(sealed(accountId, tokens)).where(eq(accountToken.accountId, accountId));
    return tokens.access;
  });
}
