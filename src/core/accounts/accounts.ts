import "server-only";

import { randomBytes } from "node:crypto";
import { and, asc, eq, ne } from "drizzle-orm";
import { connector, ConnectorError, isTestMode, type AccountRef, type ConnectedAccount } from "@/connectors";
import { forgetTokens, saveTokens } from "@/connectors/tokens";
import { hasAccess } from "@/core/access/access";
import { UserError } from "@/core/user-error";
import { db, schema } from "@/db";
import type { AccountsAnswer, AccountView } from "@/lib/api-types";
import type { Platform, PostingOptions } from "@/platforms";
import { env } from "@/server/env";
import { seal, unseal } from "@/server/seal";

type Workspace = typeof schema.workspace.$inferSelect;
type Account = typeof schema.socialAccount.$inferSelect;
const { socialAccount, workspace: workspaceTable } = schema;
const ref = (a: Account): AccountRef => ({ id: a.id, platform: a.platform as Platform, externalId: a.externalId });

export async function listAccounts(workspaceId: string): Promise<AccountsAnswer> {
  const rows = await db()
    .select()
    .from(socialAccount)
    .where(eq(socialAccount.workspaceId, workspaceId))
    .orderBy(asc(socialAccount.platform), asc(socialAccount.name));
  return {
    connectable: connector.platforms(),
    tiktokOnlyPrivate: !isTestMode() && env().TIKTOK_APP_APPROVED !== "yes",
    testMode: isTestMode(),
    accounts: rows.map((a): AccountView => ({
      id: a.id,
      platform: a.platform as Platform,
      name: a.name,
      status: a.status,
      inUse: a.inUse,
    })),
  };
}

/** The address that must also be registered at the platform. */
const redirectUri = (platform: Platform) => new URL(`/api/connect/${platform}`, env().APP_URL).toString();
const CONNECT = "connect";
export const CONNECT_MINUTES = 15;

/**
 * Opens the platform's own page. `ticket` goes into a cookie of this browser: only the browser that started may
 * finish, so nobody can be tricked into connecting the account of somebody else.
 */
export function startConnect(workspace: Workspace, platform: Platform): { url: string; ticket: string } {
  if (platform === "telegram") throw new UserError(400, "invalid"); // no log in page: connectTelegram
  if (!connector.platforms().includes(platform)) throw new UserError(503, "notConfigured");
  if (!hasAccess(workspace)) throw new UserError(403, "noAccess");
  const state = randomBytes(24).toString("hex");
  const verifier = randomBytes(32).toString("hex");
  const ends = Date.now() + CONNECT_MINUTES * 60_000;
  return {
    url: connector.connectUrl(platform, { state, verifier, redirectUri: redirectUri(platform) }),
    ticket: seal(CONNECT, JSON.stringify({ state, verifier, platform, workspaceId: workspace.id, ends })),
  };
}

/** What the creator did wrong while connecting, and the words for it. */
const CONNECT_PROBLEM: Record<string, string> = {
  scope_missing: "connectPermission",
  no_channel: "connectNoChannel",
  no_pages: "connectNoPage",
  bot_token: "connectBotToken",
  bot_chat: "connectBotChat",
  bot_rights: "connectBotRights",
};
function explain(e: unknown): unknown {
  const key = e instanceof ConnectorError && e.failure.code ? CONNECT_PROBLEM[e.failure.code] : undefined;
  return key ? new UserError(400, key) : e;
}

type Ticket = { state: string; verifier: string; platform: string; workspaceId: string; ends: number };

/** The creator came back from the platform. Throws a UserError with the words for the screen. */
export async function finishConnect(
  workspace: Workspace,
  platform: Platform,
  answer: { code: string | null; state: string | null; ticket: string | undefined },
): Promise<void> {
  const opened = answer.ticket ? unseal(CONNECT, answer.ticket) : null;
  const ticket = opened ? (JSON.parse(opened) as Ticket) : null;
  const fits =
    ticket !== null &&
    ticket.state === answer.state &&
    ticket.platform === platform &&
    ticket.workspaceId === workspace.id &&
    ticket.ends > Date.now();
  if (!fits) throw new UserError(400, "connectAgain");
  if (!answer.code) throw new UserError(400, "connectCancelled");

  let found: ConnectedAccount[];
  try {
    const { state, verifier } = ticket;
    found = await connector.finishConnect(platform, {
      code: answer.code,
      state,
      verifier,
      redirectUri: redirectUri(platform),
    });
  } catch (e) {
    throw explain(e);
  }
  await saveAccounts(workspace, platform, found);
}

/** Telegram: the creator's own bot posts to one channel or group. */
export async function connectTelegram(workspace: Workspace, input: { token: string; chat: string }): Promise<void> {
  if (!connector.connectBot) throw new UserError(503, "notConfigured");
  if (!hasAccess(workspace)) throw new UserError(403, "noAccess");
  let found: ConnectedAccount;
  try {
    found = await connector.connectBot(input);
  } catch (e) {
    throw explain(e);
  }
  await saveAccounts(workspace, "telegram", [found]);
}

async function saveAccounts(workspace: Workspace, platform: Platform, found: ConnectedAccount[]): Promise<void> {
  await db().transaction(async (tx) => {
    // One at a time for each creator.
    await tx.select().from(workspaceTable).where(eq(workspaceTable.id, workspace.id)).for("update");
    for (const { externalId, name, tokens } of found) {
      const key = and(
        eq(socialAccount.workspaceId, workspace.id),
        eq(socialAccount.platform, platform),
        eq(socialAccount.externalId, externalId),
      );
      const [old] = await tx.select().from(socialAccount).where(key);
      // With several Facebook Pages, the creator ticks the ones to use.
      const inUse = old && old.status !== "DISCONNECTED" ? old.inUse : found.length === 1;
      const values = { name, status: "CONNECTED" as const, inUse };
      const [saved] = old
        ? await tx.update(socialAccount).set(values).where(eq(socialAccount.id, old.id)).returning()
        : await tx
            .insert(socialAccount)
            .values({ workspaceId: workspace.id, platform, externalId, ...values })
            .returning();
      if (tokens) await saveTokens(tx, saved.id, tokens);
    }
  });
}

async function ownAccount(workspaceId: string, accountId: string) {
  const [account] = await db()
    .select()
    .from(socialAccount)
    .where(and(eq(socialAccount.id, accountId), eq(socialAccount.workspaceId, workspaceId)));
  if (!account) throw new UserError(404, "notFound");
  return account;
}

export async function setInUse(workspaceId: string, accountId: string, inUse: boolean) {
  const account = await ownAccount(workspaceId, accountId);
  if (account.platform !== "facebook") throw new UserError(400, "invalid");
  await db().update(socialAccount).set({ inUse }).where(eq(socialAccount.id, account.id));
}

/** Takes back the permission at the platform first. If that fails, nothing changes and it can be tried again. */
async function disconnect(account: Account): Promise<void> {
  if (account.status === "DISCONNECTED") return;
  await connector.disconnect(ref(account));
  await forgetTokens(account.id);
  await db().update(socialAccount).set({ status: "DISCONNECTED" }).where(eq(socialAccount.id, account.id));
}

export async function disconnectAccount(workspace: Workspace, accountId: string) {
  const account = await ownAccount(workspace.id, accountId);
  await disconnect(account);
  if (account.platform !== "facebook") return;
  // After the last Page in use, we don't keep the permission for the ones that were never ticked.
  const rest = await db()
    .select()
    .from(socialAccount)
    .where(
      and(
        eq(socialAccount.workspaceId, workspace.id),
        eq(socialAccount.platform, "facebook"),
        ne(socialAccount.status, "DISCONNECTED"),
      ),
    );
  if (rest.some((a) => a.inUse)) return;
  for (const page of rest) await disconnect(page);
}

/** When access has ended or the creator leaves. Fine to repeat. */
export async function disconnectAll(workspaceId: string): Promise<void> {
  const accounts = await db()
    .select()
    .from(socialAccount)
    .where(and(eq(socialAccount.workspaceId, workspaceId), ne(socialAccount.status, "DISCONNECTED")));
  for (const account of accounts) await disconnect(account);
}

export async function accountOptions(workspace: Workspace, accountId: string): Promise<PostingOptions> {
  const account = await ownAccount(workspace.id, accountId);
  if (account.status !== "CONNECTED") throw new UserError(409, "accountNotConnected");
  try {
    return await connector.getOptions(ref(account));
  } catch (e) {
    if (e instanceof ConnectorError && e.failure.reason === "reconnect") {
      await db().update(socialAccount).set({ status: "NEEDS_RECONNECT" }).where(eq(socialAccount.id, account.id));
      throw new UserError(409, "accountNotConnected");
    }
    throw e;
  }
}
