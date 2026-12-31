import { createHash, randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as wellKnown from "@/app/.well-known/[...path]/route";
import * as authRoute from "@/app/api/auth/[...all]/route";
import { POST as mcp } from "@/app/api/mcp/route";
import { requestDeletion } from "@/core/deletion/deletion";
import { statistics } from "@/core/posts/statistics";
import { db, schema } from "@/db";
import { DAY } from "@/lib/time";
import { closeRateLimit } from "@/server/rate-limit";
import { emptyDatabase, makeAccount } from "@/test/data";
import { clearLimits, join, jsonRequest, newVisitor, signIn, SITE } from "@/test/login";
import { makePost } from "@/test/posts";
import { forgetApps, listApps, removeApp } from "./apps";

// A made-up app connects to PostOne with the real log in code. Only the file on its website is made up.

const APP = "https://app.example.com/client.json";
const BACK = "https://app.example.com/back";
const MCP = `${SITE}/api/mcp`;
// Everything that an app may write in its file, so a missing column would show here.
const file = vi.hoisted(() => ({
  client_id: "https://app.example.com/client.json",
  client_name: "Example app",
  client_uri: "https://app.example.com",
  logo_uri: "https://app.example.com/logo.png",
  tos_uri: "https://app.example.com/terms",
  policy_uri: "https://app.example.com/privacy",
  contacts: ["hello@app.example.com"],
  software_id: "example",
  software_version: "1",
  software_statement: "a statement",
  redirect_uris: ["https://app.example.com/back"],
  post_logout_redirect_uris: ["https://app.example.com/bye"],
  token_endpoint_auth_method: "none",
  grant_types: ["authorization_code", "refresh_token"],
  response_types: ["code"],
  application_type: "web",
  subject_type: "public",
  dpop_bound_access_tokens: false,
  scope: "posts:read offline_access",
}));
vi.mock("@better-auth/cimd/node", () => ({ fetchClientMetadataResource: async () => Response.json(file) }));
vi.mock("next/headers", () => ({ cookies: async () => ({ set: () => {} }), headers: async () => new Headers() }));
vi.mock("@/server/queue", () => ({ enqueuePublish: vi.fn(), enqueueCheck: vi.fn() }));

beforeEach(async () => {
  await emptyDatabase();
  await clearLimits();
});
afterAll(closeRateLimit);

const get = (path: string, cookie = "") =>
  authRoute.GET(
    new Request(new URL(path, SITE), {
      headers: { host: "127.0.0.1:5000", cookie, "x-forwarded-for": newVisitor(), accept: "text/html" },
    }),
  );
const token = (values: Record<string, string>) =>
  authRoute.POST(
    new Request(`${SITE}/api/auth/oauth2/token`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", "x-forwarded-for": newVisitor() },
      body: new URLSearchParams({ client_id: APP, resource: MCP, ...values }),
    }),
  );
const where = (res: Response) => new URL(res.headers.get("location")!, SITE);

async function newCreator(email: string) {
  await join(email);
  const { cookie } = await signIn(email);
  const [user] = await db().select().from(schema.user).where(eq(schema.user.email, email));
  const [workspace] = await db().select().from(schema.workspace).where(eq(schema.workspace.ownerUserId, user.id));
  return { cookie, userId: user.id, email, workspace, workspaceId: workspace.id };
}

function question(more: Record<string, string> = {}) {
  const verifier = randomBytes(32).toString("base64url");
  const query = new URLSearchParams({
    response_type: "code",
    client_id: APP,
    redirect_uri: BACK,
    scope: "posts:read offline_access",
    state: "abc",
    resource: MCP,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
    ...more,
  });
  return { verifier, path: `/api/auth/oauth2/authorize?${query}` };
}

/** Asks for permission and answers as the creator. The address where the browser goes next. */
async function decide(cookie: string, accept: boolean) {
  const { verifier, path } = question();
  const page = where(await get(path, cookie));
  expect(page.pathname).toBe("/connect-app");
  const res = await authRoute.POST(
    jsonRequest(
      "/api/auth/oauth2/consent",
      { accept, oauth_query: page.search.slice(1) },
      { cookie, "x-forwarded-for": newVisitor() },
    ),
  );
  expect(res.status).toBe(200);
  return { verifier, url: new URL(((await res.json()) as { url: string }).url) };
}

async function connect(cookie: string) {
  const { verifier, url } = await decide(cookie, true);
  const res = await token({
    grant_type: "authorization_code",
    code: url.searchParams.get("code")!,
    redirect_uri: BACK,
    code_verifier: verifier,
  });
  expect(res.status).toBe(200);
  return (await res.json()) as { access_token: string; refresh_token: string; scope: string };
}

const ask = (access: string | null, method: string, params: object = {}, headers: Record<string, string> = {}) =>
  mcp(
    new Request(MCP, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "mcp-protocol-version": "2025-11-25",
        ...(access ? { authorization: `Bearer ${access}` } : {}),
        ...headers,
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }),
  );
/** The answer can be JSON or one event of a stream. */
async function resultOf(res: Response) {
  const text = await res.text();
  const json = text.startsWith("{")
    ? text
    : text
        .split("\n")
        .find((l) => l.startsWith("data: {"))!
        .slice(6);
  return (JSON.parse(json) as { result: Record<string, unknown> }).result;
}
async function tool(access: string, name: string, input: object = {}) {
  const res = await ask(access, "tools/call", { name, arguments: input });
  expect(res.status).toBe(200);
  const result = (await resultOf(res)) as { content: { text: string }[]; isError?: boolean };
  return { text: result.content[0].text, isError: result.isError === true };
}

describe("an app that reads posts", () => {
  it("finds out how to log in, and nobody can register an app", async () => {
    const read = async (path: string) => (await wellKnown.GET(new Request(new URL(path, SITE)))).json();
    expect(await read("/.well-known/oauth-protected-resource/api/mcp")).toMatchObject({
      resource: MCP,
      authorization_servers: [`${SITE}/api/auth`],
      scopes_supported: ["posts:read"],
    });
    const server = await read("/.well-known/oauth-authorization-server/api/auth");
    expect(server).toMatchObject({
      issuer: `${SITE}/api/auth`,
      client_id_metadata_document_supported: true,
      code_challenge_methods_supported: ["S256"],
    });
    expect(server.token_endpoint_auth_methods_supported).toContain("none");
    expect(server.registration_endpoint).toBeUndefined();
    expect((await wellKnown.GET(new Request(`${SITE}/.well-known/something`))).status).toBe(404);
  });

  it("gets nothing without permission", async () => {
    for (const wrong of [null, "wrong"]) {
      const res = await ask(wrong, "tools/list");
      expect(res.status).toBe(401);
      expect(res.headers.get("www-authenticate")).toContain(
        `resource_metadata="${SITE}/.well-known/oauth-protected-resource/api/mcp"`,
      );
    }
  });

  it("can't use the parts of the log in that PostOne doesn't need", async () => {
    const { cookie } = await newCreator("dara@example.com");
    const paths = ["oauth2/create-client", "oauth2/register", "oauth2/get-clients", "admin/oauth2/create-client"];
    for (const path of [...paths, "admin/oauth2/resources", "%6fauth2/create-client", "oauth2/introspect"]) {
      const res = await authRoute.POST(jsonRequest(`/api/auth/${path}`, {}, { cookie }));
      expect([path, res.status]).toEqual([path, 404]);
      expect((await get(`/api/auth/${path}`, cookie)).status).toBe(404);
    }
    expect((await get("/api/auth/token", cookie)).status).toBe(404);
  });

  it("must send the creator to the log in, and may only go back to its own address", async () => {
    expect(where(await get(question().path)).pathname).toBe("/login");
    const { cookie } = await newCreator("dara@example.com");
    const res = await get(question({ redirect_uri: "https://evil.example/back" }).path, cookie);
    expect(res.headers.get("location") ?? "").not.toMatch(/^https:\/\/evil/);
    expect(res.headers.get("location") ?? "").not.toContain("/connect-app");
  });

  it("gets nothing when the creator says no", async () => {
    const { cookie, userId } = await newCreator("dara@example.com");
    const { url } = await decide(cookie, false);
    expect(url.searchParams.get("error")).toBe("access_denied");
    expect(url.searchParams.get("code")).toBeNull();
    expect((await listApps(userId)).apps).toEqual([]);
  });

  it("reads only the posts of the creator who said yes, and can change nothing", async () => {
    const dara = await newCreator("dara@example.com");
    const sok = await newCreator("sok@example.com");
    await makePost({ caption: "my iced coffee", status: "LIVE", creator: dara });
    await makePost({ caption: "secret of Sok", status: "FAILED", creator: sok });
    const { access_token, scope } = await connect(dara.cookie);
    expect(scope.split(" ").sort()).toEqual(["offline_access", "posts:read"]);
    expect((await listApps(dara.userId)).apps).toMatchObject([{ name: "Example app", site: "app.example.com" }]);
    expect((await listApps(sok.userId)).apps).toEqual([]);

    const { tools } = (await resultOf(await ask(access_token, "tools/list"))) as {
      tools: { name: string; annotations: { readOnlyHint: boolean } }[];
    };
    expect(tools.map((t) => t.name).sort()).toEqual(["get_statistics", "list_accounts", "list_posts"]);
    expect(tools.every((t) => t.annotations.readOnlyHint)).toBe(true);

    const everything = async () =>
      JSON.stringify([await db().select().from(schema.post), await db().select().from(schema.postTarget)]);
    const before = await everything();
    const posts = await tool(access_token, "list_posts");
    expect(posts.text).toContain("my iced coffee");
    for (const name of tools.map((t) => t.name)) {
      expect((await tool(access_token, name)).text, name).not.toMatch(/Sok|secret/);
    }
    expect(JSON.parse((await tool(access_token, "get_statistics")).text).total).toMatchObject({ posted: 1, failed: 0 });
    expect(JSON.parse((await tool(access_token, "list_posts", { search: "tea" })).text).posts).toEqual([]);
    expect(JSON.parse((await tool(access_token, "list_posts", { status: "failed" })).text).posts).toEqual([]);
    expect(JSON.parse((await tool(access_token, "list_posts", { status: "posted" })).text).posts).toHaveLength(1);
    expect((await tool(access_token, "get_statistics", { from: "2020-01-01", to: "2026-01-01" })).isError).toBe(true);
    expect((await tool(access_token, "get_statistics", { from: "2026-02-31" })).isError).toBe(true);
    expect(await everything()).toBe(before);

    // The page of another website can't call it from a browser.
    expect((await ask(access_token, "tools/list", {}, { origin: "https://evil.example" })).status).toBe(403);
  });

  it("answers the newest version of the protocol too", async () => {
    const { cookie } = await newCreator("dara@example.com");
    const { access_token } = await connect(cookie);
    const _meta = {
      "io.modelcontextprotocol/protocolVersion": "2026-07-28",
      "io.modelcontextprotocol/clientInfo": { name: "x", version: "1" },
      "io.modelcontextprotocol/clientCapabilities": {},
    };
    const headers = { "mcp-protocol-version": "2026-07-28", "mcp-method": "tools/list" };
    const res = await ask(access_token, "tools/list", { _meta }, headers);
    expect(res.status).toBe(200);
    expect((await resultOf(res)).tools).toHaveLength(3);
  });

  it("stops at once when the creator removes it, and only the creator can", async () => {
    const dara = await newCreator("dara@example.com");
    const sok = await newCreator("sok@example.com");
    const { access_token, refresh_token } = await connect(dara.cookie);
    const [{ id }] = (await listApps(dara.userId)).apps;
    await expect(removeApp(sok.userId, id)).rejects.toMatchObject({ status: 404 });
    expect((await ask(access_token, "tools/list")).status).toBe(200);
    await removeApp(dara.userId, id);
    expect((await ask(access_token, "tools/list")).status).toBe(401);
    expect((await token({ grant_type: "refresh_token", refresh_token })).status).toBeGreaterThanOrEqual(400);
    expect((await listApps(dara.userId)).apps).toEqual([]);
  });

  it("can continue after an hour without asking again", async () => {
    const { cookie } = await newCreator("dara@example.com");
    const { refresh_token } = await connect(cookie);
    const res = await token({ grant_type: "refresh_token", refresh_token });
    expect(res.status).toBe(200);
    const { access_token } = (await res.json()) as { access_token: string };
    expect((await ask(access_token, "tools/list")).status).toBe(200);
  });

  it("reads the file of the app again later", async () => {
    const { cookie, userId } = await newCreator("dara@example.com");
    await connect(cookie);
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 2 * DAY });
    file.client_name = "New name";
    try {
      expect((await get(question().path, cookie)).status).toBeLessThan(400);
      expect((await listApps(userId)).apps).toMatchObject([{ name: "New name" }]);
    } finally {
      file.client_name = "Example app";
      vi.useRealTimers();
    }
  });

  it("stops when the creator chooses a new password after forgetting it, or deletes the account", async () => {
    const dara = await newCreator("dara@example.com");
    const first = await connect(dara.cookie);
    await forgetApps(dara.userId); // server/auth.ts calls it after a password reset
    expect((await ask(first.access_token, "tools/list")).status).toBe(401);
    const second = await connect(dara.cookie);
    expect((await ask(second.access_token, "tools/list")).status).toBe(200);
    await requestDeletion(dara.workspaceId, dara.userId);
    expect((await ask(second.access_token, "tools/list")).status).toBe(401);
    await db().delete(schema.user).where(eq(schema.user.id, dara.userId)); // the last step of the worker
    expect(await db().select().from(schema.oauthConsent)).toEqual([]);
    expect(await db().select().from(schema.oauthRefreshToken)).toEqual([]);
  });

  it("can't ask too often", async () => {
    const { cookie } = await newCreator("dara@example.com");
    const { access_token } = await connect(cookie);
    const all = await Promise.all(Array.from({ length: 65 }, () => ask(access_token, "tools/list")));
    expect(all.filter((r) => r.status === 429)).toHaveLength(5);
  });
});

it("counts posts by weekday and hour in Phnom Penh", async () => {
  const creator = await newCreator("dara@example.com");
  const { id: accountId } = await makeAccount(creator.workspaceId, "facebook");
  const post = async (status: "LIVE" | "FAILED" | "SCHEDULED", at: string) => {
    const made = await makePost({ status, creator, accountId });
    await db()
      .update(schema.postTarget)
      .set({
        publishedAt: status === "LIVE" ? new Date(at) : null,
        scheduledAt: new Date(at),
        reason: status === "FAILED" ? "platform_down" : null,
      })
      .where(eq(schema.postTarget.id, made.targetId));
  };
  await post("LIVE", "2026-12-27T18:30:00Z"); // Monday 01:30 there
  await post("LIVE", "2026-12-28T12:00:00Z"); // Monday 19:00
  await post("FAILED", "2026-12-28T12:00:00Z");
  await post("SCHEDULED", "2026-12-29T12:00:00Z");
  await post("LIVE", "2026-11-01T12:00:00Z"); // too old
  const s = await statistics(creator.workspaceId, new Date("2026-12-01T00:00:00Z"), new Date("2027-01-01T00:00:00Z"));
  expect(s.total).toEqual({ posted: 2, waiting: 1, needsCreator: 0, failed: 1, cancelled: 0 });
  expect(s.postedByWeekday).toMatchObject({ Monday: 2, Sunday: 0 });
  expect(s.postedByHour).toEqual({ "01:00": 1, "19:00": 1 });
  expect(s.problems).toMatchObject([{ reason: "platform_down", count: 1 }]);
});
