import { cookies } from "next/headers";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { accessEndsAt, hasAccess } from "@/core/access/access";
import { requestDeletion } from "@/core/deletion/deletion";
import { creatorRoute, readJson } from "@/core/http";
import { UserError } from "@/core/user-error";
import { db, schema } from "@/db";
import type { MeAnswer } from "@/lib/api-types";
import { auth } from "@/server/auth";

export const GET = creatorRoute(async ({ creator }): Promise<MeAnswer> => {
  const { workspace } = creator;
  return {
    name: creator.name,
    email: creator.email,
    language: creator.language,
    isAdmin: creator.role === "admin",
    accessEndsAt: accessEndsAt(workspace)?.toISOString() ?? null,
    hasAccess: hasAccess(workspace),
    paid: Boolean(workspace.paidUntil && workspace.paidUntil > new Date()),
  };
});

export const PATCH = creatorRoute(async ({ request, creator }) => {
  const { language } = await readJson(request, z.object({ language: z.enum(["km", "en"]) }));
  await db().update(schema.user).set({ language }).where(eq(schema.user.id, creator.userId));
  (await cookies()).set("language", language, { path: "/", maxAge: 365 * 86_400, sameSite: "lax" });
});

/** "Delete my account". The password is asked again, because it can't be undone. */
export const DELETE = creatorRoute(async ({ request, creator }) => {
  const { password } = await readJson(request, z.object({ password: z.string().min(1).max(200) }));
  const correct = await auth()
    .api.verifyPassword({ body: { password }, headers: request.headers })
    .then((r) => r.status)
    .catch(() => false);
  if (!correct) throw new UserError(403, "wrongPassword");
  await requestDeletion(creator.workspace.id, creator.userId);
}, "deleteAccount");
