import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { verifyPassword } from "better-auth/crypto";
import { db, schema } from "@/db";
import { after, DAY } from "@/lib/time";
import { emptyDatabase, makeCreator } from "@/test/data";
import { MAX_PLACES } from "./access";
import { checkInvitation, claimInvitation, createInvitation, placesUsed } from "./invitations";

const person = (code: string) => ({ code, name: "Dara", password: "a long password", language: "km" as const });
const invite = (email = "New@Example.com", more = {}) => createInvitation(db(), { email, ...more });

beforeEach(emptyDatabase);

describe("invitations", () => {
  it("makes the user, the password and the workspace, and works once", async () => {
    const { code } = await invite(undefined, { trialDays: 60 });
    expect(await checkInvitation(code)).toEqual({ email: "new@example.com" });

    const { userId } = await claimInvitation(person(code));
    const [user] = await db().select().from(schema.user);
    expect(user).toMatchObject({ id: userId, email: "new@example.com", role: "creator", language: "km" });
    const [account] = await db().select().from(schema.account);
    expect(account.password).not.toContain("a long password");
    expect(await verifyPassword({ hash: account.password!, password: "a long password" })).toBe(true);
    const [workspace] = await db().select().from(schema.workspace);
    expect(workspace.ownerUserId).toBe(userId);
    expect(Math.round((workspace.trialEndsAt!.getTime() - Date.now()) / DAY)).toBe(60);

    expect(await checkInvitation(code)).toBeNull();
    await expect(claimInvitation(person(code))).rejects.toMatchObject({ key: "invitationInvalid" });
  });

  it("gives one user when two people join at the same moment", async () => {
    const { code } = await invite();
    const results = await Promise.allSettled([1, 2, 3, 4].map(() => claimInvitation(person(code))));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await db().select().from(schema.user)).toHaveLength(1);
    expect(await db().select().from(schema.workspace)).toHaveLength(1);
  });

  it("refuses an old link, a replaced link and a made-up code", async () => {
    const first = await invite();
    const second = await invite();
    await expect(claimInvitation(person(first.code))).rejects.toMatchObject({ key: "invitationInvalid" });
    await db()
      .update(schema.invitation)
      .set({ expiresAt: after(new Date(), -1000) })
      .where(eq(schema.invitation.id, second.id));
    await expect(claimInvitation(person(second.code))).rejects.toMatchObject({ key: "invitationInvalid" });
    await expect(claimInvitation(person("x".repeat(43)))).rejects.toMatchObject({ key: "invitationInvalid" });
    expect(await db().select().from(schema.user)).toHaveLength(0);
  });

  it("keeps the invitation unused when the account can't be made", async () => {
    const { code, id } = await invite("taken@example.com");
    await db().insert(schema.user).values({ id: "u1", name: "Other", email: "taken@example.com" });
    await expect(claimInvitation(person(code))).rejects.toMatchObject({ key: "accountExists" });
    const [row] = await db().select().from(schema.invitation).where(eq(schema.invitation.id, id));
    expect(row.usedAt).toBeNull();
    await expect(invite("taken@example.com")).rejects.toMatchObject({ key: "accountExists" });
  });

  it("never saves the code itself", async () => {
    const { code } = await invite();
    expect(JSON.stringify(await db().select().from(schema.invitation))).not.toContain(code);
  });

  it("gives an admin no trial end", async () => {
    const { code } = await invite("long@example.com", { role: "admin" });
    await claimInvitation(person(code));
    const [user] = await db().select().from(schema.user);
    const [workspace] = await db().select().from(schema.workspace);
    expect([user.role, workspace.trialEndsAt]).toEqual(["admin", null]);
  });

  it("stops at the number of places in the plan", async () => {
    await makeCreator({ trialEndsAt: after(new Date(), -30 * DAY) }); // ended long ago: the place is free
    for (let i = 0; i < MAX_PLACES - 1; i++) await makeCreator(i % 2 ? {} : { trialEndsAt: null });
    expect(await placesUsed(db())).toBe(MAX_PLACES - 1);
    await invite("last@example.com");
    await expect(invite("more@example.com")).rejects.toMatchObject({ key: "noPlaces" });
    await invite("last@example.com"); // a new link for the same person needs no extra place
  });
});
