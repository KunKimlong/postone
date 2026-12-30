import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AccountRef, PublishRequest } from "@/connectors";
import { saveTokens } from "@/connectors/tokens";
import { db } from "@/db";
import { after, HOUR, MINUTE } from "@/lib/time";
import { emptyDatabase, makeAccount, makeCreator } from "@/test/data";
import { OPTIONS } from "@/test/posts";
import { youtubeConnector as youtube } from ".";

// A made-up YouTube that behaves like developers.google.com says. Nothing leaves this computer.

vi.mock("@/server/env", async (original) => {
  const real = await original<typeof import("@/server/env")>();
  return { ...real, env: () => ({ ...real.env(), GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "secret" }) };
});
vi.mock("node:timers/promises", () => ({ setTimeout: async () => {} }));

type Call = { url: string; method: string; headers: Headers; body: unknown };
type Answer = Response | "lost" | undefined;
const MB = 1024 * 1024;
const ZEROS = new Uint8Array(10 * MB);
const SCOPE = "https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly";
const ADDRESS = "https://www.googleapis.com/upload/youtube/v3/videos?upload_id=";

let calls: Call[] = [];
let before: (call: Call) => Answer = () => undefined; // instead of YouTube
let onTheWayBack: (call: Call) => Answer = () => undefined; // YouTube did it, but the answer changes
let sessions: { size: number; has: number; videoId?: string }[] = [];
let status: object = {};
let renewed = 0;
const videos = () => sessions.filter((s) => s.videoId);

const json = (value: unknown, code = 200) => Response.json(value, { status: code });
const refuse = (reason: string, code = 403) =>
  json({ error: { code, message: "secret words", errors: [{ reason }] } }, code);

function answer({ url, method, headers, body }: Call): Response {
  if (url === "https://oauth2.googleapis.com/token") {
    const isRenewal = (body as URLSearchParams).get("grant_type") === "refresh_token";
    renewed += Number(isRenewal);
    return json({
      access_token: `access-${renewed}`,
      expires_in: 3599,
      scope: SCOPE,
      ...(!isRenewal && { refresh_token: "refresh-new" }),
    });
  }
  if (url === "https://oauth2.googleapis.com/revoke") return json({});
  if (url.includes("/channels?")) return json({ items: [{ id: "UC1", snippet: { title: "ឆានែល សុខា" } }] });
  if (url.includes("/videos?part=status")) return json({ items: [{ status }] });
  if (url.startsWith("https://files.example/")) {
    const [, first, last] = /bytes=(\d+)-(\d+)/.exec(headers.get("range")!)!;
    return new Response(ZEROS.subarray(0, Number(last) - Number(first) + 1), { status: 206 });
  }
  if (method === "POST" && url.includes("uploadType=resumable")) {
    sessions.push({ size: Number(headers.get("x-upload-content-length")), has: 0 });
    return new Response(null, { status: 200, headers: { location: ADDRESS + (sessions.length - 1) } });
  }
  if (method === "PUT" && url.startsWith(ADDRESS)) {
    const s = sessions[Number(url.slice(ADDRESS.length))];
    const range = /bytes (\d+)-(\d+)\//.exec(headers.get("content-range")!);
    if (range && Number(range[1]) === s.has) s.has = Number(range[2]) + 1;
    if (s.has === s.size) return json({ id: (s.videoId ??= `video-${sessions.indexOf(s)}`) }, 201);
    return new Response(null, { status: 308, headers: s.has ? { range: `bytes=0-${s.has - 1}` } : {} });
  }
  throw new Error(`Unexpected address: ${url}`);
}

let account: AccountRef;
const tokens = (accessEndsAt = after(new Date(), HOUR)) =>
  db().transaction((tx) =>
    saveTokens(tx, account.id, {
      access: "access-0",
      refresh: "refresh-0",
      accessEndsAt,
      refreshEndsAt: new Date("2100-01-01"),
    }),
  );

beforeEach(async () => {
  await emptyDatabase();
  [calls, sessions, renewed, status] = [[], [], 0, { uploadStatus: "processed" }];
  before = onTheWayBack = () => undefined;
  const { workspace } = await makeCreator();
  account = { id: (await makeAccount(workspace.id, "youtube", "UC1")).id, platform: "youtube", externalId: "UC1" };
  await tokens();
  vi.stubGlobal("fetch", async (url: string | URL, init: RequestInit = {}) => {
    const call = {
      url: String(url),
      method: init.method ?? "GET",
      headers: new Headers(init.headers),
      body: init.body,
    };
    calls.push(call);
    const instead = before(call);
    if (instead === "lost") throw new TypeError("fetch failed");
    if (instead) return instead;
    const normal = answer(call);
    const back = onTheWayBack(call);
    if (back === "lost") throw new TypeError("fetch failed");
    return back ?? normal;
  });
});
afterEach(() => vi.unstubAllGlobals());

const starts = vi.fn<PublishRequest["starts"]>(async () => {});
function request(sizeBytes = 25 * MB): PublishRequest {
  starts.mockReset();
  return {
    attemptId: "a",
    account,
    kind: "video",
    caption: "សួស្តី",
    files: [{ link: async () => "https://files.example/x", mimeType: "video/mp4", sizeBytes }],
    target: { platform: "youtube", options: { ...OPTIONS.youtube, title: " ចំណងជើង ", privacy: "unlisted" } },
    starts,
  };
}
const isPiece = (c: Call) => c.method === "PUT" && !c.headers.get("content-range")!.includes("*");
const isLast = (c: Call) => isPiece(c) && c.headers.get("content-range")!.endsWith(`-${25 * MB - 1}/${25 * MB}`);

describe("log in", () => {
  const start = { state: "s", verifier: "v", redirectUri: "http://127.0.0.1:5000/api/connect/youtube" };

  it("opens Google's page and asks for a permission that lasts", () => {
    const url = new URL(youtube.connectUrl("youtube", start));
    expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: "id",
      redirect_uri: start.redirectUri,
      response_type: "code",
      scope: SCOPE,
      state: "s",
      access_type: "offline",
      prompt: "consent select_account",
    });
  });

  it("changes the code into the channel and its permission", async () => {
    const [found] = await youtube.finishConnect("youtube", { ...start, code: "c" });
    expect(found).toMatchObject({ externalId: "UC1", name: "ឆានែល សុខា", tokens: { refresh: "refresh-new" } });
  });

  it("refuses a log in without every permission, or without a channel", async () => {
    before = (c) =>
      c.url.endsWith("/token")
        ? json({ access_token: "a", refresh_token: "r", expires_in: 1, scope: SCOPE.split(" ")[0] })
        : undefined;
    await expect(youtube.finishConnect("youtube", { ...start, code: "c" })).rejects.toMatchObject({
      failure: { code: "scope_missing" },
    });
    before = (c) => (c.url.includes("/channels?") ? json({}) : undefined);
    await expect(youtube.finishConnect("youtube", { ...start, code: "c" })).rejects.toMatchObject({
      failure: { code: "no_channel" },
    });
  });

  it("keeps the old refresh token, because Google doesn't send it again", async () => {
    for (let i = 1; i <= 2; i++) {
      await tokens(new Date()).then(() => youtube.publish(request(1000)));
      const last = calls.filter((c) => c.url.endsWith("/token")).at(-1)!;
      expect((last.body as URLSearchParams).get("refresh_token")).toBe("refresh-0");
    }
    expect(videos()).toHaveLength(2);
  });

  it("takes the permission back, and a refused one is gone already", async () => {
    await youtube.disconnect(account);
    expect((calls[0].body as URLSearchParams).get("token")).toBe("refresh-0");
    before = () => json({ error: "invalid_token" }, 400);
    await youtube.disconnect(account);
    before = () => "lost";
    await expect(youtube.disconnect(account)).rejects.toMatchObject({ failure: { group: "temporary" } });
  });
});

describe("posting", () => {
  it("sends every answer of the creator, saves the address first, then the video", async () => {
    const req = request();
    starts.mockImplementationOnce(async () => expect(calls.filter(isPiece)).toHaveLength(0));
    expect(await youtube.publish(req)).toEqual({ kind: "accepted" });
    expect(starts.mock.calls).toEqual([[`${ADDRESS}0`], ["video-0"]]);
    const init = calls.find((c) => c.url.includes("uploadType"))!;
    expect(new URL(init.url).searchParams.get("part")).toBe("snippet,status,paidProductPlacementDetails");
    expect(JSON.parse(init.body as string)).toEqual({
      snippet: { title: "ចំណងជើង", description: "សួស្តី" },
      status: { privacyStatus: "unlisted", selfDeclaredMadeForKids: false },
      paidProductPlacementDetails: { hasPaidProductPlacement: false },
    });
    expect(calls.filter(isPiece).map((c) => c.headers.get("content-range"))).toEqual([
      `bytes 0-${10 * MB - 1}/${25 * MB}`,
      `bytes ${10 * MB}-${20 * MB - 1}/${25 * MB}`,
      `bytes ${20 * MB}-${25 * MB - 1}/${25 * MB}`,
    ]);
  });

  it("the answer to the last piece is lost: asks, finds the video, and makes no second one", async () => {
    let lose = 1;
    onTheWayBack = (c) => (isLast(c) && lose-- > 0 ? "lost" : undefined);
    expect(await youtube.publish(request())).toEqual({ kind: "accepted" });
    expect(calls.filter(isLast)).toHaveLength(1);
    expect(videos()).toHaveLength(1);
  });

  it(
    "whatever is lost, one attempt never makes two videos, and 'failed' means there is none",
    { timeout: 30_000 },
    async () => {
      const seen = new Set<string>();
      for (let seed = 1; seed <= 150; seed++) {
        let x = seed * 7919;
        const chance = (n: number) => (x = (x * 48271) % 2147483647) % 100 < n;
        const bad = seed % 3 ? 25 : 70;
        sessions = [];
        const isPut = (c: Call) => c.method === "PUT";
        before = (c) =>
          isPut(c) && chance(bad) ? (chance(50) ? "lost" : new Response(null, { status: 503 })) : undefined;
        onTheWayBack = (c) => (isPut(c) && chance(bad) ? "lost" : undefined);
        const { kind } = await youtube.publish(request(11 * MB + seed)); // two pieces
        seen.add(kind);
        expect(videos().length, `seed ${seed}`).toBeLessThanOrEqual(1);
        if (kind === "failed") expect(videos(), `seed ${seed}`).toHaveLength(0);
        if (kind === "accepted") expect(videos(), `seed ${seed}`).toHaveLength(1);
      }
      expect([...seen].sort()).toEqual(["accepted", "failed", "unknown"]);
    },
  );

  it("no answer to the start, or a wrong upload address: nothing is sent", async () => {
    before = (c) => (c.url.includes("uploadType") ? "lost" : undefined);
    expect(await youtube.publish(request())).toMatchObject({ kind: "failed", group: "temporary" });
    before = (c) =>
      c.url.includes("uploadType") ? new Response(null, { headers: { location: "https://evil.example/" } }) : undefined;
    expect(await youtube.publish(request())).toMatchObject({ kind: "failed", code: "no_upload_address" });
    expect(starts).not.toHaveBeenCalled();
  });

  it.each([
    ["uploadLimitExceeded", "daily_limit"],
    ["quotaExceeded", "youtube_app_limit"],
    ["authError", "reconnect"],
    ["accessNotConfigured", "our_problem"],
    ["invalidTitle", "content_rejected"],
    ["something_new", "unknown"],
  ])("refused with %s: %s", async (code, reason) => {
    before = (c) => (c.url.includes("uploadType") ? refuse(code) : undefined);
    const result = await youtube.publish(request());
    expect(result).toMatchObject({ kind: "failed", reason, code });
    expect(JSON.stringify(result)).not.toContain("secret words");
  });

  it("the last piece is refused for a reason that says nothing about the video: not 'failed'", async () => {
    before = (c) => (isLast(c) ? refuse("authError", 401) : undefined);
    expect(await youtube.publish(request())).toEqual({ kind: "unknown" });
    before = (c) => (isLast(c) ? refuse("uploadLimitExceeded", 400) : undefined);
    expect(await youtube.publish(request())).toMatchObject({ kind: "failed", reason: "daily_limit" });
  });
});

describe("the result", () => {
  const ask = (remoteId: string | null, minutes = 1) => {
    const sentAt = new Date();
    const attempt = { attemptId: "a", account, remoteId, sentAt, sizeBytes: 25 * MB };
    return youtube.getResult(attempt, after(sentAt, minutes * MINUTE));
  };

  it("no address: nothing was sent", async () => expect(await ask(null)).toEqual({ state: "not_found" }));

  it("the worker stopped after the last byte: the address still leads to the video", async () => {
    sessions = [{ size: 25 * MB, has: 25 * MB, videoId: "abc" }];
    expect(await ask(`${ADDRESS}0`)).toEqual({ state: "live", url: "https://www.youtube.com/watch?v=abc" });
  });

  it("the worker stopped in the middle: sent again only when nobody can be sending any more", async () => {
    sessions = [{ size: 25 * MB, has: 10 * MB }];
    expect(await ask(`${ADDRESS}0`, 9)).toEqual({ state: "publishing", unsure: true });
    expect(await ask(`${ADDRESS}0`, 11)).toEqual({ state: "not_found" });
  });

  it("an address that has ended, or no answer, never means 'not posted'", async () => {
    before = (c) => (c.method === "PUT" ? new Response(null, { status: 404 }) : undefined);
    await expect(ask(`${ADDRESS}0`, 999)).rejects.toMatchObject({ failure: { code: "http_404" } });
    before = (c) => (c.method === "PUT" ? "lost" : undefined);
    expect(await ask(`${ADDRESS}0`, 999)).toEqual({ state: "publishing", unsure: true });
  });

  it.each([
    [{ uploadStatus: "uploaded" }, { state: "publishing" }],
    [
      { uploadStatus: "failed", failureReason: "codec" },
      { state: "failed", reason: "file_problem" },
    ],
    [
      { uploadStatus: "rejected", rejectionReason: "copyright" },
      { state: "failed", reason: "content_rejected" },
    ],
    [{ uploadStatus: "rejected", rejectionReason: "uploaderAccountSuspended" }, { reason: "checkpoint" }],
  ])("%o", async (value, expected) => {
    status = value;
    expect(await ask("abc")).toMatchObject(expected);
  });
});
