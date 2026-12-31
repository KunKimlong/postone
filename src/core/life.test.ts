import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { connector } from "@/connectors";
import { endAccess } from "@/core/access/expire";
import { alertLong, emailCreators } from "@/core/alerts/alerts";
import { tellLong } from "@/core/alerts/telegram";
import { finishDeletions, requestDeletion } from "@/core/deletion/deletion";
import { sendEmail } from "@/core/email";
import { publishTarget } from "@/core/posts/publish";
import { db, schema } from "@/db";
import { after, DAY, HOUR, MINUTE } from "@/lib/time";
import { emptyDatabase, makeAccount, makeCreator } from "@/test/data";
import { makePost, readTarget } from "@/test/posts";
import { files } from "@/test/storage";

vi.mock("@/server/queue", () => ({ enqueuePublish: vi.fn(), enqueueCheck: vi.fn() }));
vi.mock("@/server/storage", () => import("@/test/storage"));
vi.mock("@/core/alerts/telegram", () => ({ tellLong: vi.fn(async () => true) }));
vi.mock("@/core/email", async (original) => ({
  ...(await original<typeof import("@/core/email")>()),
  sendEmail: vi.fn(async () => true),
}));
vi.mock("@/server/env", async (original) => {
  const real = await original<typeof import("@/server/env")>();
  return { ...real, env: () => ({ ...real.env(), TELEGRAM_BOT_TOKEN: "1:x", TELEGRAM_CHAT_ID: "1" }) };
});

const emails = () => vi.mocked(sendEmail).mock.calls.map(([kind]) => kind);
const readWorkspace = async (id: string) =>
  (await db().select().from(schema.workspace).where(eq(schema.workspace.id, id)))[0];

const statuses = async (workspaceId: string) =>
  (await db().select().from(schema.socialAccount).where(eq(schema.socialAccount.workspaceId, workspaceId))).map(
    (a) => a.status,
  );

beforeEach(async () => {
  await emptyDatabase();
  files.clear();
  vi.mocked(sendEmail).mockClear();
  vi.mocked(tellLong).mockClear().mockResolvedValue(true);
});

describe("when access ends", () => {
  it("reminds once, 3 days before", async () => {
    await makeCreator({ trialEndsAt: after(new Date(), 2 * DAY) });
    await makeCreator({ trialEndsAt: after(new Date(), 5 * DAY) });
    await endAccess();
    await endAccess();
    expect(emails()).toEqual(["trial_ending"]);
  });

  it("stops the scheduled posts, tells the creator once, and frees the place after 3 days", async () => {
    const creator = await makeCreator({ trialEndsAt: after(new Date(), -MINUTE) });
    const { targetId } = await makePost({ creator, status: "SCHEDULED", runAt: after(new Date(), DAY) });
    const remove = vi.spyOn(connector, "disconnect").mockClear();
    await endAccess();
    await endAccess();
    await emailCreators();
    expect(await readTarget(targetId)).toMatchObject({ status: "NEEDS_ACTION", reason: "access_ended" });
    expect(emails()).toEqual(["access_ended"]);
    expect(remove).not.toHaveBeenCalled();

    await endAccess(after(new Date(), 3 * DAY + MINUTE));
    expect(remove).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ platform: "facebook" }));
    expect(await statuses(creator.workspace.id)).toEqual(["DISCONNECTED"]);
    await endAccess(after(new Date(), 4 * DAY));
    expect(remove).toHaveBeenCalledOnce();
  });

  it("a creator who pays in time keeps the connected accounts", async () => {
    const creator = await makeCreator({ trialEndsAt: after(new Date(), -MINUTE) });
    await makeAccount(creator.workspace.id, "tiktok");
    await endAccess();
    await db()
      .update(schema.workspace)
      .set({ paidUntil: after(new Date(), 30 * DAY) })
      .where(eq(schema.workspace.id, creator.workspace.id));
    await endAccess(after(new Date(), 4 * DAY));
    expect(await readWorkspace(creator.workspace.id)).toMatchObject({ accessEndedAt: null });
    expect(await statuses(creator.workspace.id)).toEqual(["CONNECTED"]);
  });
});

describe("messages about posts that stopped", () => {
  it("never hold the caption, the title or the email text", async () => {
    const secret = "SECRETWORD";
    const { targetId } = await makePost({ platform: "youtube", caption: `${secret} #expired` });
    await db()
      .update(schema.postTarget)
      .set({ options: { title: secret, privacy: "public", paidPromotion: false, madeForKids: false } });
    // What the code gives to the logger, before the logger removes anything.
    const { log } = await import("@/server/log");
    const spies = (["debug", "info", "warn", "error", "fatal"] as const).map((level) => vi.spyOn(log, level));
    await publishTarget(targetId);
    await alertLong();
    await emailCreators();
    const logged = spies.flatMap((s) => s.mock.calls);
    expect(logged.length).toBeGreaterThan(0);
    const [text] = vi.mocked(tellLong).mock.calls[0];
    expect(text).toContain("Test Creator");
    expect(text + JSON.stringify(vi.mocked(sendEmail).mock.calls) + JSON.stringify(logged)).not.toContain(secret);
  });

  it("tells Long about each post once, and again later if Telegram was down", async () => {
    await makePost({ status: "FAILED" });
    vi.mocked(tellLong).mockResolvedValueOnce(false);
    expect(await alertLong()).toBe(0);
    expect(await alertLong()).toBe(1);
    expect(await alertLong()).toBe(0);
  });

  it("sends a creator one email an hour, however many posts failed", async () => {
    const creator = await makeCreator();
    const { accountId } = await makePost({ creator, status: "FAILED" });
    await makePost({ creator, accountId, status: "FAILED" });
    await emailCreators();
    await makePost({ creator, accountId, status: "FAILED" });
    await emailCreators();
    expect(emails()).toHaveLength(1);
    await emailCreators(after(new Date(), HOUR + MINUTE));
    expect(emails()).toHaveLength(2);
  });

  it("stops at 80 emails a day, so password emails still go out", async () => {
    await db()
      .insert(schema.emailDelivery)
      .values(Array.from({ length: 80 }, () => ({ kind: "failures" as const, toEmail: "a@example.com", ok: true })));
    await makePost({ status: "FAILED" });
    await emailCreators();
    expect(emails()).toEqual([]);
  });
});

describe("deleting an account", () => {
  it("leaves nothing of this creator, keeps the payment, and touches nobody else", async () => {
    const gone = await makeCreator();
    const stays = await makeCreator();
    for (const c of [gone, stays]) {
      const { mediaId } = await makePost({ creator: c, platform: "tiktok", status: "LIVE" });
      const [m] = await db().select().from(schema.mediaAsset).where(eq(schema.mediaAsset.id, mediaId!));
      files.set(m.r2Key, Buffer.from("x"));
      await db().insert(schema.emailDelivery).values({ kind: "reset", toEmail: c.email, ok: true });
      await db().insert(schema.payment).values({
        workspaceId: c.workspace.id,
        payerName: "Payer",
        amountCents: 900,
        paidUntil: new Date(),
        recordedByUserId: stays.userId,
      });
    }
    const waiting = await makePost({
      creator: gone,
      status: "SCHEDULED",
      runAt: after(new Date(), DAY),
      accountId: (await makeAccount(gone.workspace.id, "facebook")).id,
    });
    const remove = vi.spyOn(connector, "disconnect").mockClear().mockRejectedValueOnce(new Error("down"));

    await requestDeletion(gone.workspace.id, gone.userId);
    expect((await readTarget(waiting.targetId)).status).toBe("CANCELED");
    expect(await finishDeletions()).toBe(0); // the platform was down: nothing is lost, and it is tried again
    expect(files.size).toBe(2);
    expect(await finishDeletions()).toBe(1);

    expect(remove).toHaveBeenCalledTimes(3); // one failed, then both accounts
    expect(files.size).toBe(1);
    expect(emails()).toEqual(["account_deleted"]);
    const count = async (table: string) =>
      Number((await db().execute(sql.raw(`select count(*) from "${table}"`))).rows[0].count);
    for (const table of ["user", "workspace", "social_account", "media_asset", "post", "post_media", "post_target"]) {
      expect([table, await count(table)]).toEqual([table, 1]);
    }
    expect(await count("payment")).toBe(2);
    const everything = await db().execute(sql`select to_email from email_delivery`);
    expect(everything.rows).toEqual([{ to_email: stays.email }]);
  });
});
