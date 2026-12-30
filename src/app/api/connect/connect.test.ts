import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/accounts/connect/route";
import type { Creator } from "@/core/access/session";
import { db, schema } from "@/db";
import { emptyDatabase, makeCreator } from "@/test/data";
import { disconnectAccount } from "@/core/accounts/accounts";
import { POST as connectBot } from "@/app/api/accounts/connect/telegram/route";
import { GET } from "./[platform]/route";

// From the button to the saved account, with the made-up platform.

let current: Creator | null = null;
vi.mock("@/core/access/session", () => ({ getCreator: async () => current }));

const BASE = "http://127.0.0.1:5000";
async function creator(): Promise<Creator> {
  const c = await makeCreator();
  return { userId: c.userId, name: "x", email: c.email, language: "en", role: "creator", workspace: c.workspace };
}
async function start(platform = "tiktok") {
  const answer = await POST(
    new Request(`${BASE}/api/accounts/connect`, {
      method: "POST",
      headers: { host: "127.0.0.1:5000", origin: BASE, "x-postone": "1" },
      body: JSON.stringify({ platform }),
    }),
    { params: Promise.resolve({}) },
  );
  const cookie = answer.headers.get("set-cookie")!;
  return { url: ((await answer.json()) as { url: string }).url, cookie, ticket: cookie.split(";")[0] };
}
async function comeBack(url: string, ticket: string, platform = "tiktok") {
  const request = new NextRequest(url, { headers: { cookie: ticket } });
  const answer = await GET(request, { params: Promise.resolve({ platform }) });
  return answer.headers.get("location");
}
const accounts = () => db().select().from(schema.socialAccount);

beforeEach(async () => {
  await emptyDatabase();
  current = await creator();
});

describe("connecting an account", () => {
  it("saves it once, also when it is connected again", async () => {
    for (let i = 0; i < 2; i++) {
      const { url, ticket, cookie } = await start();
      expect(cookie).toMatch(/HttpOnly; SameSite=Lax/);
      expect(await comeBack(url, ticket)).toBe(`${BASE}/app/accounts?connected=1`);
    }
    expect(await accounts()).toMatchObject([
      { platform: "tiktok", name: "Fake TikTok", status: "CONNECTED", inUse: true },
    ]);
  });

  it("several Facebook Pages: the creator ticks the ones to use", async () => {
    const { url, ticket } = await start("facebook");
    await comeBack(url, ticket, "facebook");
    expect((await accounts()).map((a) => a.inUse)).toEqual([false, false]);
  });

  it("disconnecting the last Page in use also lets go of the ones that were never ticked", async () => {
    const { url, ticket } = await start("facebook");
    await comeBack(url, ticket, "facebook");
    const { workspace } = current!;
    const [one, two] = await accounts();
    const use = (id: string, inUse: boolean) =>
      db().update(schema.socialAccount).set({ inUse }).where(eq(schema.socialAccount.id, id));
    const status = async () => (await accounts()).map((a) => a.status).sort();
    await use(one.id, true);
    await use(two.id, true);
    await disconnectAccount(workspace, one.id);
    expect(await status()).toEqual(["CONNECTED", "DISCONNECTED"]);
    await start("facebook").then((again) => comeBack(again.url, again.ticket, "facebook"));
    expect(await status()).toEqual(["CONNECTED", "CONNECTED"]);
    await disconnectAccount(workspace, two.id);
    expect(await status()).toEqual(["DISCONNECTED", "DISCONNECTED"]);
  });

  it("Telegram: the creator's own bot instead of a log in page", async () => {
    const connect = async (json: object) => {
      const answer = await connectBot(
        new Request(`${BASE}/api/accounts/connect/telegram`, {
          method: "POST",
          headers: { "x-postone": "1", origin: BASE, host: new URL(BASE).host },
          body: JSON.stringify(json),
        }),
        { params: Promise.resolve({}) },
      );
      return [answer.status, ((await answer.json()) as { error?: { key: string } }).error?.key];
    };
    expect(await connect({ token: "wrong", chat: "@a" })).toEqual([400, "connectBotToken"]);
    expect(await connect({ token: "", chat: "@a" })).toEqual([400, "invalid"]);
    expect(await accounts()).toEqual([]);
    for (let i = 0; i < 2; i++) expect(await connect({ token: "good", chat: "@a" })).toEqual([200, undefined]);
    expect(await accounts()).toMatchObject([{ platform: "telegram", status: "CONNECTED", inUse: true }]);
    current = null;
    expect(await connect({ token: "good", chat: "@a" })).toEqual([401, "notLoggedIn"]);
  });

  it("refuses an answer that this browser and this creator didn't ask for", async () => {
    const first = await start();
    const second = await start();
    const again = `${BASE}/app/accounts?problem=connectAgain`;
    expect(await comeBack(first.url, "connect=")).toBe(again); // no ticket: another browser
    expect(await comeBack(first.url, second.ticket)).toBe(again); // the state of another log in
    expect(await comeBack(first.url, first.ticket.slice(0, -4) + "AAAA")).toBe(again); // a changed ticket
    expect(await comeBack(first.url, first.ticket, "youtube")).toBe(again); // another platform
    current = await creator();
    expect(await comeBack(first.url, first.ticket)).toBe(again); // another creator
    current = null;
    expect(await comeBack(first.url, first.ticket)).toBe(`${BASE}/login`);
    expect(await accounts()).toEqual([]);
  });

  it("a ticket ends after 15 minutes", async () => {
    const { url, ticket } = await start();
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 16 * 60_000 });
    expect(await comeBack(url, ticket)).toContain("problem=connectAgain");
    vi.useRealTimers();
  });

  it("says it when the creator tapped Cancel", async () => {
    const { url, ticket } = await start();
    const state = new URL(url).searchParams.get("state");
    expect(await comeBack(`${BASE}/api/connect/tiktok?error=access_denied&state=${state}`, ticket)).toContain(
      "problem=connectCancelled",
    );
  });
});
