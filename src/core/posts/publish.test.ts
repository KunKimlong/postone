import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { connector, ConnectorError } from "@/connectors";
import { fakePosts } from "@/connectors/fake";
import { db, schema } from "@/db";
import { after, HOUR, MINUTE } from "@/lib/time";
import { emptyDatabase, makeAccount, makeCreator } from "@/test/data";
import { attemptsOf, makePost, OPTIONS, readTarget } from "@/test/posts";
import { changeTarget } from "./actions";
import { checkAttempt, nextCheck, publishTarget } from "./publish";
import { queueDuePosts } from "./schedule";

// The jobs are run by hand here, so each test decides exactly what is lost and when.
vi.mock("@/server/queue", () => ({ enqueuePublish: vi.fn(), enqueueCheck: vi.fn() }));
vi.mock("@/server/storage", () => ({ downloadLink: async () => "https://files.example.com/x" }));

const posted = (caption: string) => fakePosts().filter((p) => p.caption === caption);
/** Runs every check that is due, like the scheduler does. */
async function check(targetId: string, now = after(new Date(), 5 * MINUTE)) {
  for (const a of await attemptsOf(targetId)) await checkAttempt(a.id, now);
}

/** Holds everyone until `size` have arrived, so they really do the next step at the same moment. */
function gate(size: number) {
  let open = () => {};
  const opened = new Promise<void>((resolve) => (open = resolve));
  let arrived = 0;
  return () => {
    if (++arrived === size) open();
    return opened;
  };
}

beforeEach(emptyDatabase);
afterEach(() => vi.restoreAllMocks());

describe("sending once and only once", () => {
  it("posts, then shows Live with a link", async () => {
    const { targetId } = await makePost({ caption: "simple" });
    await publishTarget(targetId);
    expect((await readTarget(targetId)).status).toBe("PUBLISHING");
    await check(targetId);
    expect(await readTarget(targetId)).toMatchObject({ status: "LIVE", link: expect.stringContaining("https://") });
    expect(posted("simple")).toHaveLength(1);
  });

  it("lets only one of ten workers through at the same moment", async () => {
    const { targetId } = await makePost({ platform: "tiktok", caption: "race" });
    const real = connector.getOptions.bind(connector);
    const together = gate(10); // everyone has read "QUEUED" before anyone may continue
    vi.spyOn(connector, "getOptions").mockImplementation(async (...args) => {
      await together();
      return real(...args);
    });
    await Promise.all(Array.from({ length: 10 }, () => publishTarget(targetId)));
    expect(posted("race")).toHaveLength(1);
    expect(await attemptsOf(targetId)).toHaveLength(1);
  });

  it("no answer, but it was posted: finds it and doesn't send again", async () => {
    const { targetId } = await makePost({ caption: "#maybe one" });
    await publishTarget(targetId);
    expect((await attemptsOf(targetId))[0].state).toBe("UNKNOWN");
    await check(targetId);
    expect((await readTarget(targetId)).status).toBe("LIVE");
    expect(posted("#maybe one")).toMatchObject([{ calls: 1 }]);
  });

  it("no answer and never arrived: sends the same attempt again, with the same ID", async () => {
    const { targetId } = await makePost({ caption: "#lost one" });
    await publishTarget(targetId);
    const [{ id }] = await attemptsOf(targetId);
    expect(posted("#lost one")).toHaveLength(0);
    await Promise.all([check(targetId), check(targetId), check(targetId)]);
    await check(targetId);
    expect((await readTarget(targetId)).status).toBe("LIVE");
    expect(posted("#lost one")).toMatchObject([{ key: id }]);
    expect(await attemptsOf(targetId)).toHaveLength(1);
  });

  it("an unsure platform: waits, and sends again only when it certainly never arrived", async () => {
    const { targetId } = await makePost({ caption: "half a video" });
    const publish = vi.spyOn(connector, "publish").mockResolvedValueOnce({ kind: "unknown" });
    await publishTarget(targetId);
    const result = vi.spyOn(connector, "getResult");
    result.mockResolvedValueOnce({ state: "publishing", unsure: true });
    await check(targetId);
    expect((await attemptsOf(targetId))[0].state).toBe("UNKNOWN");
    result.mockResolvedValueOnce({ state: "not_found" });
    await check(targetId);
    expect(publish).toHaveBeenCalledTimes(2);
    expect(posted("half a video")).toHaveLength(1);
  });

  it("a platform that is sure it has everything: never sent again", async () => {
    const { targetId } = await makePost({ caption: "all of it" });
    const publish = vi.spyOn(connector, "publish").mockResolvedValueOnce({ kind: "unknown" });
    await publishTarget(targetId);
    const result = vi.spyOn(connector, "getResult");
    result.mockResolvedValueOnce({ state: "publishing" });
    await check(targetId);
    result.mockResolvedValueOnce({ state: "not_found" });
    await check(targetId);
    expect(publish).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["after the post arrived", true],
    ["before the post arrived", false],
  ])("the worker stops in the middle of sending, %s", async (_name, arrived) => {
    const caption = `stopped ${arrived}`;
    const { targetId } = await makePost({ caption });
    const real = connector.publish.bind(connector);
    const spy = vi.spyOn(connector, "publish").mockImplementationOnce(async (request) => {
      if (arrived) await real(request);
      return new Promise(() => {}); // this worker never comes back
    });
    void publishTarget(targetId);
    await vi.waitFor(async () => expect((await attemptsOf(targetId))[0]?.state).toBe("SENDING"));
    await vi.waitFor(() => expect(spy).toHaveBeenCalledOnce());

    // A second worker: the job runs again, and the scheduler looks. Nothing may be sent yet.
    await publishTarget(targetId);
    await checkAttempt((await attemptsOf(targetId))[0].id);
    expect(posted(caption)).toHaveLength(arrived ? 1 : 0);

    // Later, two checks at the same moment. Only one may send it again.
    const realResult = connector.getResult.bind(connector);
    const together = gate(2);
    vi.spyOn(connector, "getResult").mockImplementation(async (...args) => {
      const result = await realResult(...args);
      await together();
      return result;
    });
    await Promise.all([check(targetId), check(targetId)]);
    expect(spy).toHaveBeenCalledTimes(arrived ? 1 : 2);
    await check(targetId, after(new Date(), 10 * MINUTE));
    expect((await readTarget(targetId)).status).toBe("LIVE");
    expect(posted(caption)).toHaveLength(1);
  });

  it("a worker that was asleep can't go on after another one took over", async () => {
    const { targetId } = await makePost({ caption: "asleep" });
    const real = connector.publish.bind(connector);
    let wake = () => {};
    const asleep = new Promise<void>((resolve) => (wake = resolve));
    vi.spyOn(connector, "publish").mockImplementationOnce(async (request) => {
      await asleep;
      return real(request);
    });
    const first = publishTarget(targetId);
    await vi.waitFor(async () => expect((await attemptsOf(targetId))[0]?.state).toBe("SENDING"));
    vi.spyOn(connector, "publish").mockImplementationOnce(() => new Promise(() => {}));
    void check(targetId); // the second worker starts the same attempt again
    const [before] = await attemptsOf(targetId);
    await vi.waitFor(async () => {
      expect((await attemptsOf(targetId))[0].sentAt).not.toEqual(before.sentAt);
    });
    wake();
    await first;
    expect(posted("asleep")).toHaveLength(0);
    expect((await attemptsOf(targetId))[0]).toMatchObject({ state: "SENDING", remoteId: null });
  });

  it("an account that TikTok refuses before sending asks to reconnect", async () => {
    const { targetId, accountId } = await makePost({ platform: "tiktok", caption: "refused before" });
    vi.spyOn(connector, "getOptions").mockRejectedValueOnce(
      new ConnectorError({ group: "connection", reason: "reconnect", code: "invalid_grant" }),
    );
    await publishTarget(targetId);
    expect(await readTarget(targetId)).toMatchObject({ status: "NEEDS_ACTION", reason: "reconnect" });
    const [account] = await db().select().from(schema.socialAccount).where(eq(schema.socialAccount.id, accountId));
    expect(account.status).toBe("NEEDS_RECONNECT");
  });

  it("gives up after 20 hours without an answer, and asks the creator to look first", async () => {
    const { targetId } = await makePost({ caption: "silent" });
    await publishTarget(targetId);
    vi.spyOn(connector, "getResult").mockResolvedValueOnce({ state: "publishing" });
    await check(targetId, after(new Date(), 21 * HOUR));
    expect(await readTarget(targetId)).toMatchObject({ status: "NEEDS_ACTION", reason: "no_clear_answer" });
    expect(posted("silent")).toHaveLength(1);
  });

  it("the database itself refuses a second open attempt", async () => {
    const { targetId } = await makePost({ caption: "index" });
    await publishTarget(targetId);
    await expect(
      db().insert(schema.publishAttempt).values({ id: crypto.randomUUID(), targetId, number: 2, state: "SENDING" }),
    ).rejects.toThrow();
  });
});

describe("after a certain failure", () => {
  it("a temporary failure is tried again by itself, with a new ID", async () => {
    const { targetId } = await makePost({ caption: "#busy one" });
    await publishTarget(targetId);
    const waiting = await readTarget(targetId);
    expect(waiting).toMatchObject({ status: "QUEUED", autoRetries: 1 });
    await publishTarget(targetId); // too early
    expect(await attemptsOf(targetId)).toHaveLength(1);

    await publishTarget(targetId, after(waiting.runAt!, 1));
    await check(targetId);
    expect((await readTarget(targetId)).status).toBe("LIVE");
    const [first, second] = await attemptsOf(targetId);
    expect(first.id).not.toBe(second.id);
    expect(posted("#busy one")).toHaveLength(1);
  });

  it("stops after three tries of its own", async () => {
    const { targetId } = await makePost({ caption: "down" });
    const spy = vi
      .spyOn(connector, "publish")
      .mockResolvedValue({ kind: "failed", group: "temporary", reason: "platform_down", code: "platform_unavailable" });
    const waits: number[] = [];
    let now = new Date();
    for (let i = 0; i < 4; i++) {
      await publishTarget(targetId, now);
      const t = await readTarget(targetId);
      if (t.status === "QUEUED") waits.push(Math.round((t.runAt!.getTime() - Date.now()) / MINUTE));
      now = after(t.runAt!, 1);
    }
    spy.mockRestore();
    expect(await readTarget(targetId)).toMatchObject({ status: "FAILED", reason: "platform_down" });
    expect(waits).toEqual([1, 5, 30]);
  });

  it("the creator's Retry really posts, with a new ID", async () => {
    const { targetId, creator } = await makePost({ caption: "#fail one" });
    await publishTarget(targetId);
    await check(targetId);
    expect(await readTarget(targetId)).toMatchObject({ status: "FAILED", reason: "content_rejected" });
    await changeTarget(creator.workspace, targetId, { action: "post-now" });
    await publishTarget(targetId);
    const attempts = await attemptsOf(targetId);
    expect(attempts).toHaveLength(2);
    expect(attempts[0].id).not.toBe(attempts[1].id);
  });

  it("tapping Retry twice sends once", async () => {
    const { targetId, creator } = await makePost({ caption: "twice", status: "FAILED" });
    const both = await Promise.allSettled([
      changeTarget(creator.workspace, targetId, { action: "post-now" }),
      changeTarget(creator.workspace, targetId, { action: "post-now" }),
    ]);
    expect(both.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
  });

  it("an expired account asks to reconnect, and its other posts wait", async () => {
    const first = await makePost({ caption: "#expired" });
    await publishTarget(first.targetId);
    expect(await readTarget(first.targetId)).toMatchObject({ status: "NEEDS_ACTION", reason: "reconnect" });
    const second = await makePost({ caption: "waits", creator: first.creator, accountId: first.accountId });
    await publishTarget(second.targetId);
    expect(await readTarget(second.targetId)).toMatchObject({ status: "NEEDS_ACTION", reason: "reconnect" });
    expect(posted("waits")).toHaveLength(0);
  });

  it("a TikTok draft is never shown as posted", async () => {
    const { targetId } = await makePost({ platform: "tiktok", caption: "#draft" });
    await publishTarget(targetId);
    await check(targetId);
    expect(await readTarget(targetId)).toMatchObject({ status: "NEEDS_ACTION", reason: "in_tiktok_app" });
  });
});

describe("before sending", () => {
  it("a post more than 1 hour late is not sent by itself", async () => {
    const late = await makePost({ caption: "late", runAt: after(new Date(), -61 * MINUTE) });
    const almost = await makePost({ caption: "almost", runAt: after(new Date(), -59 * MINUTE) });
    await publishTarget(late.targetId);
    await publishTarget(almost.targetId);
    expect(await readTarget(late.targetId)).toMatchObject({ status: "NEEDS_ACTION", reason: "too_late" });
    expect(posted("late")).toHaveLength(0);
    expect(posted("almost")).toHaveLength(1);
  });

  it("nothing is sent when access has ended", async () => {
    const creator = await makeCreator({ trialEndsAt: after(new Date(), -MINUTE) });
    const { targetId } = await makePost({ caption: "no access", creator });
    await publishTarget(targetId);
    expect(await readTarget(targetId)).toMatchObject({ status: "NEEDS_ACTION", reason: "access_ended" });
    expect(posted("no access")).toHaveLength(0);
  });

  it("TikTok's choices are checked again just before sending", async () => {
    const { targetId } = await makePost({ platform: "tiktok", caption: "choices" });
    vi.spyOn(connector, "getOptions").mockResolvedValueOnce({
      tiktok: { privacyOptions: ["PUBLIC_TO_EVERYONE"], commentsOff: false, duetOff: false, stitchOff: false },
    });
    await publishTarget(targetId);
    expect(await readTarget(targetId)).toMatchObject({ status: "NEEDS_ACTION", reason: "choices" });
    expect(posted("choices")).toHaveLength(0);
  });

  it("two posts at once can't both take the last place of the day", async () => {
    const creator = await makeCreator();
    const account = await makeAccount(creator.workspace.id, "facebook");
    const make = (caption: string, status: "LIVE" | "QUEUED") =>
      makePost({ creator, accountId: account.id, caption, status });
    for (let i = 0; i < 24; i++) await make("old", "LIVE");
    await db()
      .update(schema.postTarget)
      .set({ publishedAt: after(new Date(), -HOUR) });
    const [a, b] = [await make("place", "QUEUED"), await make("place", "QUEUED")];
    await Promise.all([publishTarget(a.targetId), publishTarget(b.targetId)]);
    expect(posted("place")).toHaveLength(1);
    const reasons = [await readTarget(a.targetId), await readTarget(b.targetId)].map((t) => t.reason);
    expect(reasons).toContain("daily_limit");
  });
});

describe("the scheduler", () => {
  it("queues only what is due, and finds everything again after Redis is emptied", async () => {
    const due = await makePost({ status: "SCHEDULED" });
    const later = await makePost({ status: "SCHEDULED", runAt: after(new Date(), HOUR) });
    expect((await queueDuePosts()).publish).toEqual([due.targetId]);
    // Nothing took the job: Redis was emptied. The next minute it is there again.
    expect((await queueDuePosts()).publish).toEqual([due.targetId]);
    expect((await readTarget(later.targetId)).status).toBe("SCHEDULED");
  });

  it("finds a check that was lost", async () => {
    const { targetId } = await makePost({ caption: "lost check" });
    await publishTarget(targetId);
    const [{ id }] = await attemptsOf(targetId);
    expect((await queueDuePosts()).check).toEqual([]);
    expect((await queueDuePosts(after(new Date(), 2 * MINUTE))).check).toEqual([id]);
  });

  it("asks 30 s, 1, 2, 5, 15, 30 and 70 minutes after sending, then every hour", () => {
    const sent = new Date("2026-12-28T00:00:00Z");
    const minutes: number[] = [];
    for (let now = sent; minutes.length < 9;) {
      now = nextCheck(sent, now);
      minutes.push((now.getTime() - sent.getTime()) / MINUTE);
    }
    expect(minutes).toEqual([0.5, 1, 2, 5, 15, 30, 70, 130, 190]);
  });

  it("doesn't wait for the link of a private TikTok post, because it never comes", async () => {
    const { targetId } = await makePost({ platform: "tiktok", caption: "only me" });
    await publishTarget(targetId);
    await check(targetId);
    expect((await readTarget(targetId)).status).toBe("LIVE");
    expect((await attemptsOf(targetId))[0].nextCheckAt).toBeNull();
  });

  it("looks for a late TikTok link until it comes", async () => {
    const { targetId } = await makePost({ platform: "tiktok", caption: "late link" });
    await db()
      .update(schema.postTarget)
      .set({ options: { ...OPTIONS.tiktok, privacy: "PUBLIC_TO_EVERYONE" } });
    await publishTarget(targetId);
    await check(targetId);
    expect(await readTarget(targetId)).toMatchObject({ status: "LIVE", link: null });
    const [attempt] = await db()
      .select()
      .from(schema.publishAttempt)
      .where(eq(schema.publishAttempt.targetId, targetId));
    expect(attempt.nextCheckAt).not.toBeNull();
    vi.spyOn(connector, "getResult").mockResolvedValueOnce({ state: "live", url: "https://example.com/v" });
    await check(targetId);
    expect((await readTarget(targetId)).link).toBe("https://example.com/v");
    expect((await attemptsOf(targetId))[0].nextCheckAt).toBeNull();
  });
});
