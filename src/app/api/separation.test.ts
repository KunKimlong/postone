import { randomUUID } from "node:crypto";
import { readdirSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Creator } from "@/core/access/session";
import { db, schema } from "@/db";
import { after, DAY, MINUTE } from "@/lib/time";
import { emptyDatabase, makeAccount, makeCreator } from "@/test/data";
import { makePost, OPTIONS } from "@/test/posts";

// One creator must never see or change something of another. This test finds the API routes by itself, so a
// new route that forgets the check fails here.

let current: Creator | null = null;
vi.mock("@/core/access/session", () => ({ getCreator: async () => current, readUser: async () => null }));
vi.mock("@/server/queue", () => ({ enqueuePublish: vi.fn(), enqueueCheck: vi.fn() }));
vi.mock("@/server/storage", () => import("@/test/storage"));

type Handler = (request: Request, context: { params: Promise<Record<string, string>> }) => Promise<Response>;
const METHODS = ["GET", "POST", "PATCH", "PUT", "DELETE"] as const;
const here = import.meta.dirname;
/** Open to people who aren't logged in, or with their own check that is tested elsewhere. */
const OTHER = /^(auth|join|health|connect|admin|mcp)[\\/]/;

const routes = readdirSync(here, { recursive: true, encoding: "utf8" })
  .filter((f) => path.basename(f) === "route.ts" && !OTHER.test(f))
  .map((f) => f.replaceAll("\\", "/"));

async function handlers() {
  const all: {
    name: string;
    hasId: boolean;
    run: (id?: string, body?: unknown, headers?: object) => Promise<Response>;
  }[] = [];
  for (const file of routes) {
    const route = (await import(path.join(here, file))) as Partial<Record<(typeof METHODS)[number], Handler>>;
    for (const method of METHODS) {
      const handler = route[method];
      if (!handler) continue;
      all.push({
        name: `${method} ${file}`,
        hasId: file.includes("[id]"),
        run: (id = randomUUID(), body = {}, headers = { origin: "http://127.0.0.1:5000", "x-postone": "1" }) =>
          handler(
            new Request("http://127.0.0.1:5000/api/x", {
              method,
              headers: { host: "127.0.0.1:5000", ...headers },
              body: method === "GET" ? undefined : JSON.stringify(body),
            }),
            { params: Promise.resolve({ id }) },
          ),
      });
    }
  }
  return all;
}
const asCreator = (c: Awaited<ReturnType<typeof makeCreator>>): Creator => ({
  userId: c.userId,
  name: "x",
  email: c.email,
  language: "en",
  role: "creator",
  workspace: c.workspace,
});

beforeEach(async () => {
  await emptyDatabase();
  current = null;
});

describe("every API route", () => {
  it("is found by this test", () => expect(routes.length).toBeGreaterThanOrEqual(11));

  it("refuses someone who isn't logged in", async () => {
    for (const h of await handlers()) expect([h.name, (await h.run()).status]).toEqual([h.name, 401]);
  });

  it("refuses other websites", async () => {
    current = asCreator(await makeCreator());
    for (const h of await handlers()) {
      const evil = await h.run(undefined, {}, { origin: "https://evil.example", "x-postone": "1" });
      const noHeader = await h.run(undefined, {}, { origin: "http://127.0.0.1:5000" });
      expect([h.name, evil.status, noHeader.status]).toEqual([h.name, 403, 403]);
    }
  });

  it("answers 'not found' for everything of another creator, and changes nothing", async () => {
    const victim = await makePost({ platform: "tiktok", status: "NEEDS_ACTION" });
    current = asCreator(await makeCreator());
    const read = async () =>
      JSON.stringify([
        await db().select().from(schema.post),
        await db().select().from(schema.postTarget),
        await db().select().from(schema.mediaAsset),
        await db().select().from(schema.socialAccount),
      ]);
    const before = await read();
    const bodies = [{ inUse: false }, { numbers: [1] }, { action: "post-now" }, { action: "cancel" }];
    for (const h of (await handlers()).filter((x) => x.hasId)) {
      for (const id of [victim.postId, victim.targetId, victim.mediaId!, victim.accountId]) {
        for (const body of bodies) {
          const { status } = await h.run(id, body);
          expect([400, 404], `${h.name} answered ${status}`).toContain(status);
        }
      }
    }
    expect(await read()).toBe(before);
  });

  it("shows only the creator's own things in lists", async () => {
    await makePost({ caption: "of the other creator", status: "FAILED" });
    current = asCreator(await makeCreator());
    for (const h of (await handlers()).filter((x) => !x.hasId && x.name.startsWith("GET"))) {
      const text = await (await h.run()).text();
      expect(text, h.name).not.toMatch(/of the other creator|Test facebook/);
    }
  });
});

describe("making a post", () => {
  const send = async (body: object) => {
    const h = (await handlers()).find((x) => x.name === "POST posts/route.ts")!;
    const answer = await h.run(undefined, body);
    return { status: answer.status, body: await answer.json() };
  };
  const text = (accountId: string, more = {}) => ({
    id: randomUUID(),
    kind: "text",
    caption: "hello",
    mediaIds: [],
    targets: [{ accountId, target: { platform: "facebook", options: {} } }],
    scheduledAt: null,
    ...more,
  });

  it("tapping Post twice saves one post", async () => {
    const creator = await makeCreator();
    current = asCreator(creator);
    const body = text((await makeAccount(creator.workspace.id, "facebook")).id);
    const answers = await Promise.all([send(body), send(body), send(body)]);
    expect(answers.map((a) => a.status)).toEqual([200, 200, 200]);
    expect(await db().select().from(schema.postTarget)).toHaveLength(1);
  });

  it("refuses the account or the file of another creator", async () => {
    const victim = await makePost({ platform: "tiktok" });
    const creator = await makeCreator();
    current = asCreator(creator);
    const own = await makeAccount(creator.workspace.id, "tiktok");
    const target = { platform: "tiktok", options: OPTIONS.tiktok };
    const video = { kind: "video", mediaIds: [victim.mediaId] };
    expect((await send(text(victim.accountId, { targets: [{ accountId: victim.accountId, target }] }))).status).toBe(
      422,
    );
    const stolen = await send(text(own.id, { ...video, targets: [{ accountId: own.id, target }] }));
    expect(stolen).toMatchObject({ status: 400, body: { error: { key: "mediaMissing" } } });
    expect(await db().select().from(schema.post)).toHaveLength(1);
  });

  it("saves nothing when one of the accounts breaks a rule", async () => {
    const creator = await makeCreator();
    current = asCreator(creator);
    const good = await makeAccount(creator.workspace.id, "facebook");
    const bad = await makeAccount(creator.workspace.id, "tiktok"); // no text posts on TikTok
    const answer = await send(
      text(good.id, {
        targets: [
          { accountId: good.id, target: { platform: "facebook", options: {} } },
          { accountId: bad.id, target: { platform: "tiktok", options: OPTIONS.tiktok } },
        ],
      }),
    );
    expect(answer.status).toBe(422);
    expect(Object.keys(answer.body.targets)).toEqual([bad.id]);
    expect(await db().select().from(schema.post)).toHaveLength(0);
  });

  it("refuses a time that is past or more than 60 days away, and an ended trial", async () => {
    const creator = await makeCreator();
    current = asCreator(creator);
    const { id } = await makeAccount(creator.workspace.id, "facebook");
    const at = (ms: number) => text(id, { scheduledAt: after(new Date(), ms).toISOString() });
    expect((await send(at(-10 * MINUTE))).body.error.key).toBe("timePast");
    expect((await send(at(61 * DAY))).body.error.key).toBe("timeTooFar");
    expect((await send(at(59 * DAY))).status).toBe(200);
    current = { ...current, workspace: { ...creator.workspace, trialEndsAt: after(new Date(), -MINUTE) } };
    expect(await send(text(id))).toMatchObject({ status: 403, body: { error: { key: "noAccess" } } });
  });
});
