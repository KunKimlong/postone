import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AccountRef, PublishRequest } from "@/connectors";
import { saveTokens } from "@/connectors/tokens";
import { db } from "@/db";
import { emptyDatabase, makeAccount, makeCreator } from "@/test/data";
import { linkOf, readChat, telegramConnector as telegram } from ".";

// A made-up Telegram on this computer, with real connections: what counts here is how much of a file was sent.

const TOKEN = "123456789:AAE-made-up-token-made-up-token-000";
const CHANNEL = { id: -1001234567890, type: "channel", title: "ហាង", username: "myshop" };
type Got = { method: string; type: string; length: number; body: Buffer };

let server: Server;
let origin = "";
let got: Got[] = []; // everything that arrived completely
let answers: Record<string, [status: number, body: unknown]> = {};
let hangUp: "in the middle" | "after everything" | null = null;
let fileBytes = 1000; // what the storage really gives
const ok = (result: unknown): [number, unknown] => [200, { ok: true, result }];
const no = (code: number, description: string): [number, unknown] => [
  code,
  { ok: false, error_code: code, description },
];

async function readAll(req: IncomingMessage): Promise<Buffer | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    chunks.push(chunk);
    size += chunk.length;
    if (hangUp === "in the middle" && size > 100_000) {
      req.socket.destroy();
      return null;
    }
  }
  return Buffer.concat(chunks);
}

beforeAll(async () => {
  server = createServer(async (req, res) => {
    if (req.url === "/file") return res.end(Buffer.alloc(fileBytes, 7));
    const body = await readAll(req).catch(() => null);
    if (!body) return;
    const method = req.url!.split("/").at(-1)!;
    if (req.url !== `/bot${TOKEN}/${method}`) return res.writeHead(401).end(JSON.stringify(no(401, "Unauthorized")[1]));
    got.push({ method, type: req.headers["content-type"]!, length: Number(req.headers["content-length"]), body });
    if (hangUp) return req.socket.destroy();
    const [status, value] = answers[method] ?? ok({ message_id: 55, chat: CHANNEL });
    res.writeHead(status).end(typeof value === "string" ? value : JSON.stringify(value));
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise((done) => server.close(done)));

let account: AccountRef;
const realFetch = globalThis.fetch;
beforeEach(async () => {
  await emptyDatabase();
  [got, answers, hangUp, fileBytes] = [[], {}, null, 1000];
  answers.getMe = ok({ id: 42, is_bot: true });
  answers.getChat = ok(CHANNEL);
  answers.getChatMember = ok({ status: "administrator", can_post_messages: true });
  const { workspace } = await makeCreator();
  const { id } = await makeAccount(workspace.id, "telegram", String(CHANNEL.id));
  account = { id, platform: "telegram", externalId: String(CHANNEL.id) };
  const never = new Date("2100-01-01");
  await db().transaction((tx) =>
    saveTokens(tx, id, { access: TOKEN, refresh: TOKEN, accessEndsAt: never, refreshEndsAt: never }),
  );
  vi.stubGlobal("fetch", (url: string, init?: RequestInit) =>
    realFetch(url.replace("https://api.telegram.org", origin), init),
  );
});
afterEach(() => vi.unstubAllGlobals());

const starts = vi.fn<PublishRequest["starts"]>(async () => {});
function request(kind: PublishRequest["kind"], count = 1, sizeBytes = 1000): PublishRequest {
  starts.mockReset();
  fileBytes = sizeBytes;
  const mimeType = kind === "video" ? "video/mp4" : "image/jpeg";
  return {
    attemptId: "a",
    account,
    kind,
    caption: "សួស្តី\nពិភពលោក",
    files: kind === "text" ? [] : Array(count).fill({ link: async () => `${origin}/file`, mimeType, sizeBytes }),
    video: kind === "video" ? { width: 1080, height: 1920, seconds: 29.6 } : undefined,
    target: { platform: "telegram", options: {} },
    starts,
  };
}
const formOf = ({ type, body }: Got) =>
  new Response(new Uint8Array(body), { headers: { "Content-Type": type } }).formData();
const ask = (remoteId: string | null) =>
  telegram.getResult({ attemptId: "a", account, remoteId, sentAt: new Date(), sizeBytes: 1 });

describe("connecting a bot", () => {
  const connect = (chat = "@myshop", token = TOKEN) => telegram.connectBot!({ token, chat });
  const refused = (code: string) => ({ failure: { code } });

  it("reads every way to write a channel", () => {
    for (const text of ["@myshop", "myshop", " https://t.me/myshop ", "t.me/myshop/12"]) {
      expect(readChat(text), text).toBe("@myshop");
    }
    expect(readChat("https://t.me/c/1234567890/5")).toBe("-1001234567890");
    expect(readChat("-1001234567890")).toBe("-1001234567890");
    for (const text of ["", "my shop", "https://t.me/+AbCdEf", "../getMe", "https://evil.example/x"]) {
      expect(readChat(text), text).toBeNull();
    }
  });

  it("finds the channel and keeps the token", async () => {
    expect(await connect()).toMatchObject({
      externalId: "-1001234567890",
      name: "ហាង @myshop",
      tokens: { access: TOKEN },
    });
    expect(got.map((g) => g.method)).toEqual(["getMe", "getChat", "getChatMember"]);
    expect(JSON.parse(got[2].body.toString())).toEqual({ chat_id: CHANNEL.id, user_id: 42 });
  });

  it("says which of the three things is wrong", async () => {
    await expect(connect("@myshop", "not a token")).rejects.toMatchObject(refused("bot_token"));
    await expect(connect("@myshop", TOKEN + "x")).rejects.toMatchObject(refused("bot_token"));
    await expect(connect("no channel")).rejects.toMatchObject(refused("bot_chat"));
    answers.getChatMember = ok({ status: "administrator", can_post_messages: false });
    await expect(connect()).rejects.toMatchObject(refused("bot_rights"));
    answers.getChatMember = no(400, "Bad Request: member list is inaccessible");
    await expect(connect()).rejects.toMatchObject(refused("bot_rights"));
    answers.getChat = no(400, "Bad Request: chat not found");
    await expect(connect()).rejects.toMatchObject(refused("bot_chat"));
    answers.getMe = [502, "<html>"];
    await expect(connect()).rejects.toMatchObject({ failure: { group: "temporary" } });
  });

  it("a group: the bot may be a normal member, but not a silent one", async () => {
    answers.getChat = ok({ id: -5000, type: "group", title: "Friends" });
    answers.getChatMember = ok({ status: "member" });
    expect(await connect("-50001")).toMatchObject({ externalId: "-5000", name: "Friends" });
    answers.getChatMember = ok({ status: "restricted", is_member: true, can_send_messages: true });
    await expect(connect("-50001")).rejects.toMatchObject(refused("bot_rights"));
  });
});

describe("posting", () => {
  it("a text, saved as 'sending' first, then with its link", async () => {
    const req = request("text");
    starts.mockImplementationOnce(async () => expect(got).toHaveLength(0));
    expect(await telegram.publish(req)).toEqual({ kind: "accepted" });
    expect(JSON.parse(got[0].body.toString())).toEqual({ chat_id: account.externalId, text: req.caption });
    expect(starts.mock.calls).toEqual([["sending"], ["sent:myshop/55"]]);
    expect(await ask("sent:myshop/55")).toEqual({ state: "live", url: "https://t.me/myshop/55" });
  });

  it("a video arrives whole, with its caption and size", async () => {
    const req = request("video", 1, 3_000_000);
    expect(await telegram.publish(req)).toEqual({ kind: "accepted" });
    expect(got[0].method).toBe("sendVideo");
    expect(got[0].length).toBe(got[0].body.length);
    const form = await formOf(got[0]);
    expect((form.get("video") as File).size).toBe(3_000_000);
    expect(form.get("caption")).toBe(req.caption);
    expect([form.get("width"), form.get("height"), form.get("duration")]).toEqual(["1080", "1920", "30"]);
  });

  it("one photo is a photo, several are one album with one caption", async () => {
    await telegram.publish(request("photo"));
    expect(got[0].method).toBe("sendPhoto");
    answers.sendMediaGroup = ok([
      { message_id: 7, chat: CHANNEL },
      { message_id: 8, chat: CHANNEL },
    ]);
    const req = request("photo", 2);
    await telegram.publish(req);
    const form = await formOf(got[1]);
    expect(JSON.parse(form.get("media") as string)).toEqual([
      { type: "photo", media: "attach://photo0", caption: req.caption },
      { type: "photo", media: "attach://photo1" },
    ]);
    expect((form.get("photo1") as File).size).toBe(1000);
    expect(starts).toHaveBeenLastCalledWith("sent:myshop/7");
  });

  it("the connection breaks in the middle of a video: certainly not posted, so it is tried again", async () => {
    hangUp = "in the middle";
    const answer = await telegram.publish(request("video", 1, 20_000_000));
    expect(answer).toMatchObject({ kind: "failed", group: "temporary" });
    expect(got).toEqual([]);
  });

  it.each(["text", "video"] as const)("a %s arrived, but the answer is lost: the creator must look", async (kind) => {
    hangUp = "after everything";
    expect(await telegram.publish(request(kind))).toEqual({ kind: "unknown" });
    expect(got).toHaveLength(1);
    expect(await ask(starts.mock.lastCall![0])).toMatchObject({ state: "failed", group: "maybe_posted" });
  });

  it("no connection at all: certainly not posted", async () => {
    const free = createServer().listen(0, "127.0.0.1");
    await new Promise((done) => free.once("listening", done));
    const dead = `http://127.0.0.1:${(free.address() as AddressInfo).port}`;
    await new Promise((done) => free.close(done));
    vi.stubGlobal("fetch", (_url: string, init?: RequestInit) => realFetch(dead, init));
    expect(await telegram.publish(request("text"))).toMatchObject({ kind: "failed", group: "temporary" });
  });

  it("our storage gives too little or nothing: Telegram never gets a whole request", async () => {
    const req = request("video", 1, 500_000);
    fileBytes = 400_000;
    expect(await telegram.publish(req)).toMatchObject({ kind: "failed", code: "storage_unavailable" });
    expect(got).toEqual([]);
  });

  it.each([
    [401, "Unauthorized", "reconnect"],
    [403, "Forbidden: bot was kicked from the channel chat", "reconnect"],
    [400, "Bad Request: not enough rights to send text messages to the chat", "reconnect"],
    [429, "Too Many Requests: retry after 5", "platform_down"],
    [400, "Bad Request: PHOTO_INVALID_DIMENSIONS", "file_problem"],
    [400, "Bad Request: something new", "unknown"],
  ])("refused with %i %s: %s", async (status, words, reason) => {
    answers.sendMessage = no(status, words);
    const result = await telegram.publish(request("text"));
    expect(result).toMatchObject({ kind: "failed", reason });
    expect(JSON.stringify(result)).not.toContain(words);
  });

  it("a server error or a strange answer doesn't mean 'not posted'", async () => {
    for (const answer of [[500, "oops"], [502, "<html>"], [200, "<html>"], no(500, "Internal")] as [
      number,
      unknown,
    ][]) {
      answers.sendMessage = answer;
      expect(await telegram.publish(request("text"))).toEqual({ kind: "unknown" });
    }
  });

  it("another worker has the attempt: nothing is sent", async () => {
    const req = request("text");
    starts.mockRejectedValueOnce(new Error("lost"));
    await expect(telegram.publish(req)).rejects.toThrow("lost");
    expect(got).toEqual([]);
    expect(await ask(null)).toEqual({ state: "not_found" });
  });
});

it("makes links for public and private channels, and none for a small group", async () => {
  expect(linkOf({ message_id: 5, chat: { id: -1001234567890, type: "supergroup" } })).toBe("c/1234567890/5");
  expect(linkOf({ message_id: 5, chat: { id: -5000, type: "group" } })).toBe("");
  expect(await ask("sent:")).toEqual({ state: "live", url: undefined });
});
