import "server-only";

import { and, arrayContains, desc, eq, isNull } from "drizzle-orm";
import { UserError } from "@/core/user-error";
import { db, schema } from "@/db";
import type { AppsAnswer } from "@/lib/api-types";
import { appAddress, appsPossible, onlyThisComputer, READ_SCOPE } from "@/server/app-address";

// Apps that a creator lets read their posts. The "Allow" of the creator is the row in oauth_consent.

const { oauthAccessToken, oauthClient, oauthConsent, oauthRefreshToken, workspace } = schema;

/** "app.example.com", or null for an address that isn't on the internet, such as a program on this computer. */
export function siteOf(address: string | undefined): string | null {
  try {
    const { protocol, hostname } = new URL(address ?? "");
    return protocol === "https:" ? hostname : null;
  } catch {
    return null;
  }
}

/** What the creator sees before "Allow". The app writes its name itself, so its website is shown too. */
export async function askingApp(clientId: string, redirectUri: string) {
  const [app] = await db()
    .select({ name: oauthClient.name, disabled: oauthClient.disabled })
    .from(oauthClient)
    .where(eq(oauthClient.clientId, clientId));
  if (!app || app.disabled) return null;
  return { name: app.name ?? "", site: siteOf(clientId), sendsTo: siteOf(redirectUri) };
}

export async function listApps(userId: string): Promise<AppsAnswer> {
  const rows = await db()
    .select({
      id: oauthConsent.id,
      clientId: oauthConsent.clientId,
      name: oauthClient.name,
      at: oauthConsent.createdAt,
    })
    .from(oauthConsent)
    .innerJoin(oauthClient, eq(oauthClient.clientId, oauthConsent.clientId))
    .where(eq(oauthConsent.userId, userId))
    .orderBy(desc(oauthConsent.createdAt));
  return {
    address: appsPossible() ? appAddress() : null,
    onlyThisComputer: onlyThisComputer(),
    apps: rows.map((r) => ({ id: r.id, name: r.name ?? "", site: siteOf(r.clientId), since: r.at.toISOString() })),
  };
}

/** From now on the app gets nothing: every question of an app looks for the "Allow" first. */
export async function removeApp(userId: string, id: string): Promise<void> {
  await db().transaction(async (tx) => {
    const [gone] = await tx
      .delete(oauthConsent)
      .where(and(eq(oauthConsent.id, id), eq(oauthConsent.userId, userId)))
      .returning();
    if (!gone) throw new UserError(404, "notFound");
    for (const table of [oauthAccessToken, oauthRefreshToken]) {
      await tx.delete(table).where(and(eq(table.userId, userId), eq(table.clientId, gone.clientId)));
    }
  });
}

export async function forgetApps(userId: string): Promise<void> {
  await db().transaction(async (tx) => {
    for (const table of [oauthConsent, oauthAccessToken, oauthRefreshToken]) {
      await tx.delete(table).where(eq(table.userId, userId));
    }
  });
}

/** The workspace that this app may read, or null when the creator removed the app or is leaving PostOne. */
export async function workspaceForApp(userId: string, clientId: string): Promise<string | null> {
  const [found] = await db()
    .select({ id: workspace.id })
    .from(oauthConsent)
    .innerJoin(workspace, eq(workspace.ownerUserId, oauthConsent.userId))
    .where(
      and(
        eq(oauthConsent.userId, userId),
        eq(oauthConsent.clientId, clientId),
        arrayContains(oauthConsent.scopes, [READ_SCOPE]),
        isNull(workspace.deletionRequestedAt),
      ),
    );
  return found?.id ?? null;
}
