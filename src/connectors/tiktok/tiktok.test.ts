import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConnectorError, type AccountRef, type PublishRequest } from "@/connectors";
import { saveTokens } from "@/connectors/tokens";
import { db, schema } from "@/db";
import { after, HOUR, MINUTE } from "@/lib/time";
import { emptyDatabase, makeAccount, makeCreator } from "@/test/data";
import { OPTIONS } from "@/test/posts";
import { tiktokConnector as tiktok } from ".";
import { pieces } from "./upload";

// A made-up TikTok that answers like the examples on developers.tiktok.com. Nothing leaves this computer.

const settings = vi.hoisted(() => ({ TIKTOK_APP_APPROVED: "no" }));
vi.mock("@/server/env", async (original) => {
  const real = await original<typeof import("@/server/env")>();
  return {
    ...real,
    env: () => ({ ...real.env(), TIKTOK_CLIENT_KEY: "key", TIKTOK_CLIENT_SECRET: "secret", ...settings }),
  };
});

type Call = { url: string; method: string; headers: Headers; body: unknown };
let calls: Call[] = [];
type Answer = Response | "lost" | undefined;
/** Special answers for one test. Undefined: the normal answer. */
let special: (call: Call) => Answer = () => undefined;

const MB = 1024 * 1024;
const json = (value: unknown, status = 200) => Response.json(value, { status });
const ok = (data: unknown) => json({ data, error: { code: "ok", message: "", log_id: "x" } });
const refuse = (code: string, status = 403) =>
  json({ data: {}, error: { code, message: "secret words", log_id: "x" } }, status);
let refreshed = 0;
let size = 0;

function normal({ url, headers }: Call): Response {
  const path = new URL(url).pathname;
  if (path === "/v2/oauth/token/") {
    refreshed++;
    return json({
      access_token: `access-${refreshed}`,
      refresh_token: `refresh-${refreshed}`,
      expires_in: 7200,
      refresh_expires_in: 15_552_000,
      open_id: "open-1",
      scope: "user.info.basic,video.publish",
    });
  }
  if (path === "/v2/oauth/revoke/") return json({});
  if (path === "/v2/user/info/") return ok({ user: { open_id: "open-1", display_name: "សុខា" } });
  if (path.endsWith("/creator_info/query/")) {
    return ok({
      creator_username: "sokha",
      creator_nickname: "Sokha Cooks",
      privacy_level_options: ["PUBLIC_TO_EVERYONE", "MUTUAL_FOLLOW_FRIENDS", "SELF_ONLY"],
      max_video_post_duration_sec: 300,
      duet_disabled: true,
    });
  }
  if (path.endsWith("/video/init/"))
    return ok({ publish_id: "pub-1", upload_url: "https://open-upload.example/v?id=1" });
  if (path.endsWith("/status/fetch/")) return ok({ status: "PUBLISH_COMPLETE" });
  if (url.startsWith("https://files.example/")) {
    const [, first, last] = /bytes=(\d+)-(\d+)/.exec(headers.get("range")!)!;
    return new Response(new Uint8Array(Number(last) - Number(first) + 1), { status: 206 });
  }
  if (url.startsWith("https://open-upload.example/")) {
    const last = Number(/-(\d+)\//.exec(headers.get("content-range")!)![1]);
    return new Response(null, { status: last === size - 1 ? 201 : 206 });
  }
  throw new Error(`Unexpected address: ${url}`);
}

let account: AccountRef;
async function tokens(accessEndsAt = after(new Date(), HOUR)) {
  await db().transaction((tx) =>
    saveTokens(tx, account.id, {
      access: "access-0",
      refresh: "refresh-0",
      accessEndsAt,
      refreshEndsAt: after(new Date(), 1000 * HOUR),
    }),
  );
}

beforeEach(async () => {
  await emptyDatabase();
  calls = [];
  special = () => undefined;
  refreshed = 0;
  settings.TIKTOK_APP_APPROVED = "no";
  const { workspace } = await makeCreator();
  const { id } = await makeAccount(workspace.id, "tiktok", "open-1");
  account = { id, platform: "tiktok", externalId: "open-1" };
  await tokens();
  vi.stubGlobal("fetch", async (url: string | URL, init: RequestInit = {}) => {
    const call = {
      url: String(url),
      method: init.method ?? "GET",
      headers: new Headers(init.headers),
      body: init.body,
    };
    calls.push(call);
    const answer = special(call) ?? normal(call);
    if (answer === "lost") throw new TypeError("fetch failed");
    return answer;
  });
});
afterEach(() => vi.unstubAllGlobals());

const to = (part: string) => calls.filter((c) => c.url.includes(part));
const starts = vi.fn<PublishRequest["starts"]>(async () => {});
function request(sizeBytes = 1000): PublishRequest {
  size = sizeBytes;
  starts.mockReset();
  return {
    attemptId: "a",
    account,
    kind: "video",
    caption: "សួស្តី #hello",
    files: [{ link: async () => "https://files.example/x", mimeType: "video/mp4", sizeBytes }],
    target: { platform: "tiktok", options: { ...OPTIONS.tiktok, allowComments: true } },
    starts,
  };
}

describe("log in", () => {
  const start = { state: "s", verifier: "v".repeat(64), redirectUri: "http://127.0.0.1:5000/api/connect/tiktok" };

  it("opens TikTok's own page, with a hex code challenge on your own computer", () => {
    const url = new URL(tiktok.connectUrl("tiktok", start));
    expect(url.origin + url.pathname).toBe("https://www.tiktok.com/v2/auth/authorize/");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_key: "key",
      response_type: "code",
      scope: "user.info.basic,video.publish",
      redirect_uri: start.redirectUri,
      state: "s",
      code_challenge: createHash("sha256").update(start.verifier).digest("hex"),
      code_challenge_method: "S256",
    });
    expect(url.toString()).not.toContain("secret");
  });

  it("changes the code into the account and its permission", async () => {
    const [found] = await tiktok.finishConnect("tiktok", { ...start, code: "c*1" });
    expect(found).toMatchObject({ externalId: "open-1", name: "សុខា", tokens: { access: "access-1" } });
    expect(Object.fromEntries(calls[0].body as URLSearchParams)).toEqual({
      client_key: "key",
      client_secret: "secret",
      grant_type: "authorization_code",
      code: "c*1",
      redirect_uri: start.redirectUri,
      code_verifier: start.verifier,
    });
  });

  it("refuses a log in without the permission to post", async () => {
    special = (c) =>
      c.url.includes("/oauth/token/")
        ? json({
            access_token: "a",
            refresh_token: "r",
            expires_in: 1,
            refresh_expires_in: 1,
            scope: "user.info.basic",
          })
        : undefined;
    await expect(tiktok.finishConnect("tiktok", { ...start, code: "c" })).rejects.toMatchObject({
      failure: { code: "scope_missing" },
    });
  });
});

describe("the saved permission", () => {
  it("can't be read in the database", async () => {
    const { rows } = await db().execute(sql`select * from account_token`);
    expect(JSON.stringify(rows)).not.toMatch(/access-0|refresh-0/);
  });

  it("is renewed only once, also when ten ask at the same moment", async () => {
    await tokens(after(new Date(), MINUTE)); // ends too soon
    await Promise.all(Array.from({ length: 10 }, () => tiktok.getOptions(account)));
    expect(refreshed).toBe(1);
    expect((calls.find((c) => c.url.includes("/oauth/token/"))!.body as URLSearchParams).get("refresh_token")).toBe(
      "refresh-0",
    );
    expect(new Set(to("creator_info").map((c) => c.headers.get("authorization")))).toEqual(
      new Set(["Bearer access-1"]),
    );
  });

  it("asks to reconnect when TikTok refuses to renew it", async () => {
    await tokens(new Date());
    special = (c) => (c.url.includes("/oauth/token/") ? json({ error: "invalid_grant" }, 400) : undefined);
    const problem = await tiktok.getOptions(account).catch((e: unknown) => e);
    expect(problem).toBeInstanceOf(ConnectorError);
    expect((problem as ConnectorError).failure).toMatchObject({ reason: "reconnect", code: "invalid_grant" });
  });

  it("is given back when the creator disconnects, and a refused one is gone already", async () => {
    await tiktok.disconnect(account);
    expect((to("/oauth/revoke/")[0].body as URLSearchParams).get("token")).toBe("access-0");
    special = (c) => (c.url.includes("/revoke/") ? json({ error: "invalid_request" }, 400) : undefined);
    await tiktok.disconnect(account);
    special = (c) => (c.url.includes("/revoke/") ? "lost" : undefined);
    await expect(tiktok.disconnect(account)).rejects.toBeInstanceOf(ConnectorError);
  });
});

describe("what the account allows", () => {
  it("only 'Only me' before TikTok's approval, everything after it", async () => {
    expect((await tiktok.getOptions(account)).tiktok).toMatchObject({
      nickname: "Sokha Cooks",
      privacyOptions: ["SELF_ONLY"],
      maxVideoSeconds: 300,
      duetOff: true,
      onlyPrivate: true,
    });
    settings.TIKTOK_APP_APPROVED = "yes";
    expect((await tiktok.getOptions(account)).tiktok?.privacyOptions).toHaveLength(3);
  });

  it("reads an error that comes with HTTP status 200", async () => {
    special = (c) => (c.url.includes("creator_info") ? refuse("spam_risk_too_many_posts", 200) : undefined);
    await expect(tiktok.getOptions(account)).rejects.toMatchObject({ failure: { reason: "daily_limit" } });
  });
});

describe("the pieces of a video", () => {
  it.each([
    [1, 1],
    [9 * MB, 1],
    [19 * MB, 1],
    [20 * MB, 2],
    [50_000_123, 4],
    [4096 * MB, 409],
  ])("%i bytes: TikTok's rules, and no byte is missing", (bytes, count) => {
    const { chunkSize, ranges } = pieces(bytes);
    expect(ranges).toHaveLength(count);
    expect(Math.floor(bytes / chunkSize)).toBe(count);
    expect(ranges[0][0]).toBe(0);
    expect(ranges.at(-1)![1]).toBe(bytes - 1);
    ranges.slice(1).forEach(([first], i) => expect(first).toBe(ranges[i][1] + 1));
    if (count > 1) expect(chunkSize).toBeGreaterThanOrEqual(5 * MB);
    expect(ranges.at(-1)![1] - ranges.at(-1)![0] + 1).toBeLessThanOrEqual(64 * MB);
  });
});

describe("posting", () => {
  it("sends every choice, saves TikTok's ID first, then sends the pieces in order", async () => {
    const req = request(25 * MB);
    starts.mockImplementation(async () => expect(to("open-upload")).toHaveLength(0));
    expect(await tiktok.publish(req)).toEqual({ kind: "accepted" });
    expect(starts).toHaveBeenCalledExactlyOnceWith("pub-1");
    expect(JSON.parse(to("/video/init/")[0].body as string)).toEqual({
      post_info: {
        title: "សួស្តី #hello",
        privacy_level: "SELF_ONLY",
        disable_comment: false,
        disable_duet: true,
        disable_stitch: true,
        brand_content_toggle: false,
        brand_organic_toggle: false,
      },
      source_info: { source: "FILE_UPLOAD", video_size: 25 * MB, chunk_size: 10 * MB, total_chunk_count: 2 },
    });
    expect(to("open-upload").map((c) => c.headers.get("content-range"))).toEqual([
      `bytes 0-${10 * MB - 1}/${25 * MB}`,
      `bytes ${10 * MB}-${25 * MB - 1}/${25 * MB}`,
    ]);
  });

  it("no answer to the start: certainly not posted, so it is tried again", async () => {
    special = (c) => (c.url.includes("/video/init/") ? "lost" : undefined);
    expect(await tiktok.publish(request())).toMatchObject({ kind: "failed", group: "temporary" });
    expect(starts).not.toHaveBeenCalled();
  });

  it.each([["lost" as const], [500], [403], [206]])(
    "last piece answered with %s: never 'not posted'",
    async (answer) => {
      special = (c) =>
        c.url.includes("open-upload")
          ? answer === "lost"
            ? "lost"
            : new Response(null, { status: answer })
          : undefined;
      expect(await tiktok.publish(request())).toEqual({ kind: "unknown" });
      expect(to("open-upload")).toHaveLength(1); // not sent twice
    },
  );

  it("repeats an early piece, and stops before the last one when TikTok keeps failing", async () => {
    let failures = 1;
    special = (c) =>
      c.url.includes("open-upload") && failures-- > 0 ? new Response(null, { status: 502 }) : undefined;
    expect(await tiktok.publish(request(25 * MB))).toEqual({ kind: "accepted" });
    expect(to("open-upload")).toHaveLength(3);
    failures = 99;
    calls = [];
    expect(await tiktok.publish(request(25 * MB))).toMatchObject({ kind: "failed", code: "upload_stopped" });
    expect(to(`open-upload`).every((c) => c.headers.get("content-range")!.startsWith("bytes 0-"))).toBe(true);
  });

  it("never sends half a file when the storage gives too little", async () => {
    special = (c) => (c.url.includes("files.example") ? new Response(new Uint8Array(3)) : undefined);
    expect(await tiktok.publish(request())).toMatchObject({ kind: "failed", code: "storage_unavailable" });
    expect(to("open-upload")).toHaveLength(0);
  });

  it.each([
    ["unaudited_client_can_only_post_to_private_accounts", "tiktok_not_approved"],
    ["reached_active_user_cap", "tiktok_app_limit"],
    ["access_token_invalid", "reconnect"],
    ["privacy_level_option_mismatch", "tiktok_privacy"],
    ["something_new", "unknown"],
  ])("refused with %s: %s", async (code, reason) => {
    special = (c) => (c.url.includes("/video/init/") ? refuse(code) : undefined);
    const answer = await tiktok.publish(request());
    expect(answer).toMatchObject({ kind: "failed", reason, code });
    expect(JSON.stringify(answer)).not.toContain("secret words");
  });
});

describe("the result", () => {
  const ask = (minutes = 1, remoteId: string | null = "pub-1") => {
    const sentAt = new Date();
    return tiktok.getResult(
      { attemptId: "a", account, remoteId, sentAt, sizeBytes: 1000 },
      after(sentAt, minutes * MINUTE),
    );
  };
  const status = (data: object) => {
    special = (c) => (c.url.includes("/status/fetch/") ? ok(data) : undefined);
  };

  it("no ID from TikTok: nothing was sent", async () => {
    expect(await ask(1, null)).toEqual({ state: "not_found" });
  });

  it("posted, and the long number of a public post stays exact", async () => {
    expect(await ask()).toEqual({ state: "live", url: undefined });
    special = (c) =>
      c.url.includes("/status/fetch/")
        ? new Response(
            '{"data":{"status":"PUBLISH_COMPLETE","publicaly_available_post_id":[7584037896080918529]},"error":{"code":"ok"}}',
          )
        : undefined;
    expect(await ask()).toEqual({ state: "live", url: "https://www.tiktok.com/@sokha/video/7584037896080918529" });
  });

  it("an incomplete video may be sent again only after TikTok's upload address has ended", async () => {
    status({ status: "PROCESSING_UPLOAD", uploaded_bytes: 500 });
    expect(await ask(59)).toEqual({ state: "publishing" });
    expect(await ask(66)).toEqual({ state: "not_found" });
    status({ status: "PROCESSING_UPLOAD", uploaded_bytes: 1000 }); // complete: it can still be posted
    expect(await ask(66)).toEqual({ state: "publishing" });
    status({ status: "PROCESSING_UPLOAD" }); // TikTok doesn't say
    expect(await ask(66)).toEqual({ state: "publishing" });
  });

  it("knows why it failed", async () => {
    status({ status: "FAILED", fail_reason: "frame_rate_check_failed" });
    expect(await ask()).toMatchObject({ state: "failed", group: "content", reason: "file_problem" });
    status({ status: "FAILED", fail_reason: "internal" });
    expect(await ask()).toMatchObject({ state: "failed", group: "temporary" });
  });

  it("no answer means: ask again later", async () => {
    special = (c) => (c.url.includes("/status/fetch/") ? "lost" : undefined);
    expect(await ask()).toEqual({ state: "publishing" });
  });
});

it("the admin login can't read the saved permissions", async () => {
  const { Client } = await import("pg");
  const admin = new Client({ connectionString: process.env.ADMIN_DATABASE_URL });
  await admin.connect();
  await expect(admin.query("select * from account_token")).rejects.toThrow(/permission denied/);
  await admin.end();
  expect(await db().select().from(schema.accountToken)).toHaveLength(1);
});
