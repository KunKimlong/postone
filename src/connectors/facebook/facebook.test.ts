import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AccountRef, PublishRequest } from "@/connectors";
import { saveTokens } from "@/connectors/tokens";
import { db } from "@/db";
import { emptyDatabase, makeAccount, makeCreator } from "@/test/data";
import { facebookConnector as facebook } from ".";

// A made-up Facebook that behaves like developers.facebook.com says. Nothing leaves this computer.

const settings = vi.hoisted(() => ({ FACEBOOK_LOGIN_CONFIG_ID: undefined as string | undefined }));
vi.mock("@/server/env", async (original) => {
  const real = await original<typeof import("@/server/env")>();
  return {
    ...real,
    env: () => ({ ...real.env(), FACEBOOK_APP_ID: "app", FACEBOOK_APP_SECRET: "secret", ...settings }),
  };
});

type Call = { path: string; host: string; method: string; headers: Headers; fields: Record<string, unknown> };
type Answer = Response | "lost" | undefined;
const MB = 1024 * 1024;
let calls: Call[] = [];
let before: (call: Call) => Answer = () => undefined;
let onTheWayBack: (call: Call) => Answer = () => undefined;
let page: { id: string; message?: string; permalink_url: string }[] = []; // what everybody can see
let received = 0;
let size = 0;
let videoStatus: object = {};
let permissions: { permission: string; status: string }[] = [];

const json = (value: unknown, code = 200) => Response.json(value, { status: code });
const refuse = (code: number, subcode?: number, status = 400) =>
  json({ error: { message: "secret words", code, error_subcode: subcode } }, status);
const makePublic = (message?: string) => {
  const id = `9_${page.length + 1}`;
  page.push({ id, message, permalink_url: `https://www.facebook.com/9/posts/${id}` });
  return id;
};

function answer({ path, host, method, headers, fields }: Call): Response {
  if (host === "files.example") {
    const range = /bytes=(\d+)-(\d+)/.exec(headers.get("range") ?? "");
    return new Response(new Uint8Array(range ? Number(range[2]) - Number(range[1]) + 1 : size));
  }
  if (host === "rupload.facebook.com") return json({ success: true });
  if (path === "/oauth/access_token") {
    return json({ access_token: fields.grant_type ? "long-token" : "short-token", token_type: "bearer" });
  }
  if (path === "/me") return json({ id: "u1" });
  if (path === "/u1/permissions") return method === "DELETE" ? json({ success: true }) : json({ data: permissions });
  if (path === "/u1/accounts") {
    return fields.after
      ? json({ data: [{ id: "3", name: "Third", access_token: "t3", tasks: ["CREATE_CONTENT"] }] })
      : json({
          data: [
            { id: "9", name: "ហាងកាហ្វេ", access_token: "t9", tasks: ["MANAGE", "CREATE_CONTENT"] },
            { id: "2", name: "Only looks", access_token: "t2", tasks: ["ANALYZE"] },
          ],
          paging: { cursors: { after: "x" }, next: "https://graph.facebook.com/next" },
        });
  }
  if (path === "/9/photos") return json({ id: `photo-${calls.filter((c) => c.path === "/9/photos").length}` });
  if (path === "/9/feed") {
    return method === "GET" ? json({ data: page }) : json({ id: makePublic(fields.message as string) });
  }
  if (path === "/9/video_reels") {
    if (fields.upload_phase === "start") {
      return json({ video_id: "77", upload_url: "https://rupload.facebook.com/video-upload/77" });
    }
    makePublic(fields.description as string);
    return json({ success: true });
  }
  if (path === "/9/videos") {
    const piece = () => ({ start_offset: String(received), end_offset: String(Math.min(received + 4 * MB, size)) });
    if (fields.upload_phase === "start") {
      received = 0;
      return json({ video_id: "88", upload_session_id: "s1", ...piece() });
    }
    if (fields.upload_phase === "transfer") {
      if (Number(fields.start_offset) === received) received += (fields.video_file_chunk as Blob).size;
      return json(piece());
    }
    makePublic(fields.description as string);
    return json({ success: true });
  }
  if (path === "/77" || path === "/88") {
    return json(fields.fields === "status" ? { status: videoStatus } : { permalink_url: `/reel${path}/` });
  }
  const own = page.find((p) => `/${p.id}` === path);
  if (own) return json(own);
  throw new Error(`Unexpected address: ${host}${path}`);
}

let account: AccountRef;
let workspaceId: string;
async function makePage(externalId: string, userId = "u1"): Promise<AccountRef> {
  const { id } = await makeAccount(workspaceId, "facebook", externalId);
  const never = new Date("2100-01-01");
  await db().transaction((tx) =>
    saveTokens(tx, id, { access: `t${externalId}`, refresh: userId, accessEndsAt: never, refreshEndsAt: never }),
  );
  return { id, platform: "facebook", externalId };
}

beforeEach(async () => {
  await emptyDatabase();
  [calls, page, received] = [[], [], 0];
  before = onTheWayBack = () => undefined;
  settings.FACEBOOK_LOGIN_CONFIG_ID = undefined;
  permissions = ["pages_show_list", "pages_read_engagement", "pages_manage_posts"].map((permission) => ({
    permission,
    status: "granted",
  }));
  videoStatus = { video_status: "ready", publishing_phase: { status: "complete", publish_status: "published" } };
  workspaceId = (await makeCreator()).workspace.id;
  account = await makePage("9");
  vi.stubGlobal("fetch", async (address: string | URL, init: RequestInit = {}) => {
    const url = new URL(address);
    const fields = {
      ...Object.fromEntries(url.searchParams),
      ...(init.body instanceof FormData && Object.fromEntries(init.body)),
    };
    const path = url.pathname.replace(/^\/v[\d.]+/, "");
    const call = { path, host: url.host, method: init.method ?? "GET", headers: new Headers(init.headers), fields };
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
function request(more: Partial<PublishRequest> = {}, sizeBytes = 1000): PublishRequest {
  starts.mockReset();
  size = sizeBytes;
  const file = { link: async () => "https://files.example/x", mimeType: "video/mp4", sizeBytes };
  const kind = more.kind ?? "text";
  return {
    attemptId: "a",
    account,
    kind,
    caption: "សួស្តី ពិភពលោក",
    files: kind === "text" ? [] : [file],
    target: { platform: "facebook", options: {} },
    starts,
    ...more,
  };
}
const REEL = { kind: "video" as const, video: { width: 1080, height: 1920, seconds: 30 } };
const WIDE = { kind: "video" as const, video: { width: 1920, height: 1080, seconds: 30 } };
const KINDS: [string, Partial<PublishRequest>][] = [
  ["a text", {}],
  ["a photo", { kind: "photo" }],
  ["a Reel", REEL],
  ["a wide video", WIDE],
];
const isPublic = (c: Call) => c.method === "POST" && (c.path === "/9/feed" || c.fields.upload_phase === "finish");
const ask = (remoteId: string | null) =>
  facebook.getResult({ attemptId: "a", account, remoteId, sentAt: new Date(), sizeBytes: size });

describe("log in", () => {
  const start = { state: "s", verifier: "v", redirectUri: "http://127.0.0.1:5000/api/connect/facebook" };

  it("opens Facebook's page, and comes back through localhost on your own computer", () => {
    const url = new URL(facebook.connectUrl("facebook", start));
    expect(url.origin + url.pathname).toBe("https://www.facebook.com/v27.0/dialog/oauth");
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      client_id: "app",
      redirect_uri: "http://localhost:5000/api/connect/facebook",
      scope: "pages_show_list,pages_read_engagement,pages_manage_posts",
      state: "s",
    });
    const live = { ...start, redirectUri: "https://postone.example/api/connect/facebook" };
    expect(new URL(facebook.connectUrl("facebook", live)).searchParams.get("redirect_uri")).toBe(live.redirectUri);
  });

  it("uses the configuration of Facebook Login for Business instead of the list, when there is one", () => {
    settings.FACEBOOK_LOGIN_CONFIG_ID = "123";
    const { searchParams } = new URL(facebook.connectUrl("facebook", start));
    expect([searchParams.get("config_id"), searchParams.get("scope")]).toEqual(["123", null]);
  });

  it("brings every Page where this person may post", async () => {
    const pages = await facebook.finishConnect("facebook", { ...start, code: "c" });
    expect(pages.map((p) => [p.externalId, p.name, p.tokens?.access])).toEqual([
      ["9", "ហាងកាហ្វេ", "t9"],
      ["3", "Third", "t3"],
    ]);
    const list = calls.find((c) => c.path === "/u1/accounts")!;
    expect(list.fields.access_token).toBe("long-token");
    expect(list.fields.appsecret_proof).toBe(createHmac("sha256", "secret").update("long-token").digest("hex"));
  });

  it("refuses a log in without every permission, or without a Page", async () => {
    permissions[2].status = "declined";
    const connect = () => facebook.finishConnect("facebook", { ...start, code: "c" });
    await expect(connect()).rejects.toMatchObject({ failure: { code: "scope_missing" } });
    permissions[2].status = "granted";
    before = (c) => (c.path === "/u1/accounts" ? json({ data: [] }) : undefined);
    await expect(connect()).rejects.toMatchObject({ failure: { code: "no_pages" } });
  });

  it("takes the permission back only with the last Page of this person", async () => {
    const second = await makePage("3");
    await makePage("5", "somebody-else");
    await facebook.disconnect(account);
    expect(calls).toHaveLength(0);
    const { forgetTokens } = await import("@/connectors/tokens");
    await forgetTokens(account.id);
    await facebook.disconnect(second);
    expect(calls).toMatchObject([
      { method: "DELETE", path: "/u1/permissions", fields: { access_token: "app|secret" } },
    ]);
  });
});

describe.each(KINDS)("posting %s", (_name, more) => {
  it("saves the ID after everything is ready, and right before the one call that makes it public", async () => {
    const req = request(more);
    starts.mockImplementationOnce(async () => {
      expect(calls.length > 0 || req.kind === "text").toBe(true);
      expect(calls.filter(isPublic)).toHaveLength(0);
    });
    expect(await facebook.publish(req)).toEqual({ kind: "accepted" });
    expect(starts).toHaveBeenCalled();
    expect(calls.filter(isPublic)).toHaveLength(1);
    expect(page.map((p) => p.message)).toEqual([req.caption]);
    expect(await ask(starts.mock.lastCall![0])).toMatchObject({
      state: "live",
      url: expect.stringMatching(/^https:\/\/www\.facebook\.com\//),
    });
  });

  it("another worker has the attempt: nothing becomes public", async () => {
    const req = request(more);
    starts.mockRejectedValueOnce(new Error("lost"));
    await expect(facebook.publish(req)).rejects.toThrow("lost");
    expect(page).toEqual([]);
  });

  it.each([
    ["no answer", "lost" as const],
    ["a server error", 500],
    ["'something went wrong'", 1],
  ])("it is public, but we get %s: 'unknown', then found, and never sent twice", async (_what, kind) => {
    onTheWayBack = (c) =>
      !isPublic(c)
        ? undefined
        : kind === "lost"
          ? "lost"
          : kind === 500
            ? new Response("", { status: 500 })
            : refuse(1);
    expect(await facebook.publish(request(more))).toEqual({ kind: "unknown" });
    expect(page).toHaveLength(1);
    expect(await ask(starts.mock.lastCall![0])).toMatchObject({ state: "live" });
  });

  it("a clear 'no' means it isn't posted", async () => {
    before = (c) => (isPublic(c) ? refuse(190, 463) : undefined);
    const result = await facebook.publish(request(more));
    expect(result).toMatchObject({ kind: "failed", reason: "reconnect", code: "fb_190_463" });
    expect(JSON.stringify(result)).not.toContain("secret words");
  });
});

describe("posting", () => {
  it("photos stay hidden until the post is made with all of them", async () => {
    const req = request({ kind: "photo" });
    await facebook.publish({ ...req, files: [req.files[0], req.files[0]] });
    expect(calls.filter((c) => c.path === "/9/photos").map((c) => c.fields.published)).toEqual(["false", "false"]);
    expect(calls.find(isPublic)!.fields).toMatchObject({
      "attached_media[0]": '{"media_fbid":"photo-1"}',
      "attached_media[1]": '{"media_fbid":"photo-2"}',
    });
  });

  it("a wide video goes in the pieces that Facebook asks for, and a lost piece is repeated", async () => {
    let lose = 1;
    onTheWayBack = (c) => (c.fields.upload_phase === "transfer" && lose-- > 0 ? "lost" : undefined);
    expect(await facebook.publish(request(WIDE, 9 * MB))).toEqual({ kind: "accepted" });
    expect(received).toBe(9 * MB);
    expect(page).toHaveLength(1);
  });

  it("a problem before the last call is always 'not posted'", async () => {
    for (const more of [REEL, WIDE]) {
      before = (c) => (c.host === "files.example" ? new Response(null, { status: 403 }) : undefined);
      expect(await facebook.publish(request(more))).toMatchObject({ kind: "failed", code: "storage_unavailable" });
      before = (c) => (c.host === "rupload.facebook.com" || c.fields.upload_phase === "transfer" ? "lost" : undefined);
      expect(await facebook.publish(request(more))).toMatchObject({ kind: "failed", group: "temporary" });
      expect(starts).not.toHaveBeenCalled();
    }
    expect(page).toEqual([]);
  });
});

describe("the result", () => {
  it("no ID: the last call was never made", async () => expect(await ask(null)).toEqual({ state: "not_found" }));

  it("a text that isn't on the Page is never called 'not posted'", async () => {
    makePublic("another text");
    before = (c) => (isPublic(c) ? "lost" : undefined);
    await facebook.publish(request());
    expect(await ask(starts.mock.lastCall![0])).toEqual({ state: "publishing" });
    expect(await ask("feed:1:")).toEqual({ state: "publishing" }); // a photo without words
  });

  it.each([
    [{ video_status: "processing", publishing_phase: { status: "not_started" } }, { state: "publishing" }],
    [{ video_status: "error" }, { state: "failed", reason: "file_problem" }],
    [
      { video_status: "ready", publishing_phase: { status: "error" } },
      { state: "failed", reason: "content_rejected" },
    ],
  ])("%o", async (value, expected) => {
    videoStatus = value;
    expect(await ask("video:77")).toMatchObject(expected);
  });
});
