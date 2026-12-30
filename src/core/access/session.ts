import "server-only";

import { cache } from "react";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { auth } from "@/server/auth";

// Who is asking. Every screen and API route starts here, and passes workspace.id to core/.

export type Creator = {
  userId: string;
  name: string;
  email: string;
  language: "km" | "en";
  role: "creator" | "admin";
  workspace: typeof schema.workspace.$inferSelect;
};

/** The logged in user, read once per request. */
export const readUser = cache(async () => {
  const session = await auth().api.getSession({ headers: await headers() });
  return session?.user ?? null;
});

/** Null when nobody is logged in, or when this account is being deleted. */
export const getCreator = cache(async (): Promise<Creator | null> => {
  const user = await readUser();
  if (!user) return null;
  const [workspace] = await db().select().from(schema.workspace).where(eq(schema.workspace.ownerUserId, user.id));
  if (!workspace || workspace.deletionRequestedAt) return null;
  return {
    userId: user.id,
    name: user.name,
    email: user.email,
    language: user.language === "en" ? "en" : "km",
    role: user.role === "admin" ? "admin" : "creator",
    workspace,
  };
});

/** For screens. */
export async function requireCreator(): Promise<Creator> {
  return (await getCreator()) ?? redirect("/login");
}

/**
 * For admin screens. Someone who isn't an admin sees "not found". Turning two-factor on ends every
 * older session, and a new one needs the phone code, so the setting on the user is enough to check.
 */
export async function requireAdmin(): Promise<Creator> {
  const creator = await getCreator();
  if (!creator) redirect("/login?next=/admin");
  if (creator.role !== "admin") notFound();
  if (!(await readUser())?.twoFactorEnabled) redirect("/admin/two-factor");
  return creator;
}
