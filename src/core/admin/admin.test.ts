import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { requireAdmin, requireCreator } from "@/core/access/session";
import { adminDb, db, schema } from "@/db";
import { after, DAY } from "@/lib/time";
import { closeRateLimit } from "@/server/rate-limit";
import { emptyDatabase, makeAccount, makeCreator } from "@/test/data";
import { clearLimits, join, jsonRequest, signIn, turnOnTwoFactor } from "@/test/login";
import { listCreators, listEmailProblems, listInvitations, listPayments, listProblemPosts, overview } from "./queries";

// The cookie of the person who asks.
let cookie = "";
vi.mock("next/headers", () => ({ headers: async () => new Headers({ cookie }), cookies: async () => ({}) }));

const day = (n: number) =>
  after(new Date(), n * DAY)
    .toISOString()
    .slice(0, 10);

beforeEach(async () => {
  await emptyDatabase();
  await clearLimits();
  cookie = "";
});
afterAll(closeRateLimit);

async function logInAsAdmin() {
  const { userId } = await join("long@example.com", "admin");
  cookie = (await turnOnTwoFactor((await signIn("long@example.com")).cookie)).cookie;
  return userId;
}

async function routes() {
  const [invitations, invitation, trial, payment] = await Promise.all([
    import("@/app/api/admin/invitations/route"),
    import("@/app/api/admin/invitations/[id]/route"),
    import("@/app/api/admin/creators/[id]/trial/route"),
    import("@/app/api/admin/creators/[id]/payment/route"),
  ]);
  const at = (id: string) => ({ params: Promise.resolve({ id }) });
  type Headers = Record<string, string>;
  return {
    invite: (body: unknown, h?: Headers) =>
      invitations.POST(jsonRequest("/api/admin/invitations", body, h), { params: Promise.resolve({}) }),
    cancel: (id: string, h?: Headers) =>
      invitation.DELETE(jsonRequest(`/api/admin/invitations/${id}`, {}, h, "DELETE"), at(id)),
    trial: (id: string, body: unknown, h?: Headers) =>
      trial.POST(jsonRequest(`/api/admin/creators/${id}/trial`, body, h), at(id)),
    payment: (id: string, body: unknown, h?: Headers) =>
      payment.POST(jsonRequest(`/api/admin/creators/${id}/payment`, body, h), at(id)),
  };
}

const newInvitation = { email: "dara@example.com", trialDays: 14, language: "km" };
const payment = (reference = "REF-1") => ({ amount: 5.5, reference, paidUntil: day(30) });

describe("the admin database login", () => {
  it.each([
    "select caption from post",
    "select options from post_target",
    "select link from post_target",
    "select id from media_asset",
    "select password from account",
    "select token from session",
    "select secret from two_factor",
    "select code_hash from invitation",
    `update "user" set role = 'admin'`,
    "delete from post",
    "delete from admin_log",
  ])("is refused: %s", async (query) => {
    const error = await adminDb()
      .execute(sql.raw(query))
      .then(
        () => null,
        (e: Error) => e,
      );
    expect(String((error?.cause as Error | undefined)?.message ?? error?.message)).toMatch(/permission denied/);
  });
});

describe("who can open the admin page", () => {
  const all = async (h?: Record<string, string>) => {
    const r = await routes();
    const { workspace } = await makeCreator();
    const answers = await Promise.all([
      r.invite(newInvitation, h),
      r.cancel(workspace.id, h),
      r.trial(workspace.id, { until: day(30) }, h),
      r.payment(workspace.id, payment(), h),
    ]);
    return answers.map((a) => a.status);
  };
  const nothingChanged = async () => {
    expect(await db().select().from(schema.adminLog)).toHaveLength(0);
    expect(await db().select().from(schema.payment)).toHaveLength(0);
  };

  it("not a visitor", async () => {
    expect(await all()).toEqual([401, 401, 401, 401]);
    await expect(requireAdmin()).rejects.toMatchObject({ digest: expect.stringContaining("/login") });
    await expect(requireCreator()).rejects.toMatchObject({ digest: expect.stringContaining("/login") });
    await nothingChanged();
  });

  it("not a creator, also with two-factor", async () => {
    await join("dara@example.com");
    cookie = (await turnOnTwoFactor((await signIn("dara@example.com")).cookie)).cookie;
    expect(await all()).toEqual([403, 403, 403, 403]);
    await expect(requireAdmin()).rejects.toMatchObject({ digest: expect.stringContaining("404") });
    expect((await requireCreator()).email).toBe("dara@example.com");
    await nothingChanged();
  });

  it("not an admin without two-factor", async () => {
    await join("long@example.com", "admin");
    cookie = (await signIn("long@example.com")).cookie;
    expect(await all()).toEqual([403, 403, 403, 403]);
    await expect(requireAdmin()).rejects.toMatchObject({ digest: expect.stringContaining("/admin/two-factor") });
    await nothingChanged();
  });

  it("not another website with the admin's cookie", async () => {
    await logInAsAdmin();
    expect((await requireAdmin()).role).toBe("admin");
    expect(await all({ origin: "https://evil.example" })).toEqual([403, 403, 403, 403]);
    expect(await all({ "x-postone": "" })).toEqual([403, 403, 403, 403]);
    await nothingChanged();
  });

  it("not an account that is being deleted", async () => {
    const userId = await logInAsAdmin();
    await db()
      .update(schema.workspace)
      .set({ deletionRequestedAt: new Date() })
      .where(eq(schema.workspace.ownerUserId, userId));
    expect(await all()).toEqual([401, 401, 401, 401]);
  });
});

describe("what the admin can do", () => {
  it("invites, sends the email, and cancels", async () => {
    const userId = await logInAsAdmin();
    const r = await routes();
    const res = await r.invite(newInvitation);
    const made = (await res.json()) as { link: string; emailed: boolean };
    expect(made.emailed).toBe(true);
    expect(made.link).toMatch(/^http:\/\/127\.0\.0\.1:5000\/join\?code=[\w-]{43}$/);
    const [row] = (await listInvitations()).filter((i) => i.email === newInvitation.email);
    expect(row).toMatchObject({ status: "open", trialDays: 14 });

    expect((await r.cancel(row.id)).status).toBe(200);
    expect((await listInvitations()).find((i) => i.id === row.id)?.status).toBe("ended");
    const written = await db().select().from(schema.adminLog);
    expect(written.map((l) => [l.actorUserId, l.action])).toEqual([
      [userId, "invite"],
      [userId, "cancel-invitation"],
    ]);
    expect(JSON.stringify(written)).not.toContain(new URL(made.link).searchParams.get("code"));
  });

  it("extends a trial to the end of that day in Phnom Penh, and opens the access again", async () => {
    await logInAsAdmin();
    const { workspace } = await makeCreator({ trialEndsAt: after(new Date(), -10 * DAY) });
    await db()
      .update(schema.workspace)
      .set({ accessEndedAt: new Date(), trialReminderAt: new Date() })
      .where(eq(schema.workspace.id, workspace.id));
    const r = await routes();
    expect((await r.trial(workspace.id, { until: day(20) })).status).toBe(200);
    const [now] = await db().select().from(schema.workspace).where(eq(schema.workspace.id, workspace.id));
    expect(now.trialEndsAt!.toISOString()).toBe(`${day(20)}T16:59:59.000Z`);
    expect([now.accessEndedAt, now.trialReminderAt]).toEqual([null, null]);
    expect((await listCreators()).find((c) => c.workspaceId === workspace.id)?.hasAccess).toBe(true);

    expect((await r.trial(workspace.id, { until: "2020-01-01" })).status).toBe(400);
    expect((await r.trial("not-an-id", { until: day(20) })).status).toBe(400);
    expect(await db().select().from(schema.adminLog)).toHaveLength(1);
  });

  it("records a payment once, also when it is sent twice at the same moment", async () => {
    const userId = await logInAsAdmin();
    const { workspace } = await makeCreator({ trialEndsAt: after(new Date(), -10 * DAY) });
    const r = await routes();
    const answers = await Promise.all([r.payment(workspace.id, payment()), r.payment(workspace.id, payment())]);
    expect(answers.map((a) => a.status).sort()).toEqual([200, 400]);

    const rows = await db().select().from(schema.payment);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ amountCents: 550, khqrReference: "REF-1", recordedByUserId: userId });
    expect(rows[0].payerName).toBe("Test Creator");
    expect((await listCreators()).find((c) => c.workspaceId === workspace.id)?.hasAccess).toBe(true);
    expect(await listPayments()).toHaveLength(1);
    expect(await db().select().from(schema.adminLog)).toHaveLength(1);
  });

  it("sees problem posts without what is in them", async () => {
    await logInAsAdmin();
    const { userId, workspace } = await makeCreator();
    const account = await makeAccount(workspace.id, "facebook");
    const [post] = await db()
      .insert(schema.post)
      .values({
        id: randomUUID(),
        workspaceId: workspace.id,
        kind: "TEXT",
        caption: "secret words",
        createdByUserId: userId,
      })
      .returning();
    const target = {
      postId: post.id,
      workspaceId: workspace.id,
      socialAccountId: account.id,
      options: { title: "secret title" },
      link: "https://facebook.com/secret",
      status: "FAILED" as const,
      errorCode: "E1",
      scheduledAt: new Date(),
      runAt: new Date(),
    };
    await db().insert(schema.postTarget).values(target);
    const posts = await listProblemPosts();
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatchObject({ platform: "facebook", status: "FAILED", errorCode: "E1" });
    expect(JSON.stringify(posts)).not.toContain("secret");
  });

  it("sees email problems, the places and whether the worker runs", async () => {
    await makeCreator();
    await db()
      .insert(schema.emailDelivery)
      .values([
        { kind: "reset", toEmail: "a@example.com", ok: false, problem: "Resend 422" },
        { kind: "reset", toEmail: "b@example.com", ok: true },
      ]);
    expect((await listEmailProblems()).map((e) => e.toEmail)).toEqual(["a@example.com"]);
    expect(await overview()).toMatchObject({ placesUsed: 1, places: 25, workerSeenAt: null, workerRuns: false });
    await db().insert(schema.heartbeat).values({ name: "worker", at: new Date() });
    expect((await overview()).workerRuns).toBe(true);
  });
});
