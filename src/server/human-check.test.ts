import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createInvitation } from "@/core/access/invitations";
import { db } from "@/db";
import { emptyDatabase } from "@/test/data";
import { clearLimits, join, jsonRequest, newVisitor, PASSWORD } from "@/test/login";
import { auth } from "./auth";
import { closeRateLimit } from "./rate-limit";

vi.hoisted(() => {
  process.env.TURNSTILE_SITE_KEY = "site";
  process.env.TURNSTILE_SECRET_KEY = "a-real-secret";
});
vi.mock("next/headers", () => ({ cookies: async () => ({ set: () => {} }), headers: async () => new Headers() }));

const EMAIL = "dara@example.com";
// Cloudflare, made up. It never gets a real request from a test.
const cloudflare = vi.fn<(body: Record<string, string>) => Promise<Response>>();
const says = (answer: object) => cloudflare.mockImplementation(async () => Response.json(answer));

beforeEach(async () => {
  await emptyDatabase();
  await clearLimits();
  cloudflare.mockReset();
  vi.stubGlobal("fetch", (_url: string, init: RequestInit) => cloudflare(JSON.parse(String(init.body))));
});
afterAll(async () => {
  vi.unstubAllGlobals();
  await closeRateLimit();
});

async function call(path: string, body: object, token?: string, ip = newVisitor()) {
  const headers = { "x-forwarded-for": ip, ...(token ? { "x-human-check": token } : {}) };
  const res = await auth().handler(jsonRequest(`/api/auth${path}`, body, headers));
  return { status: res.status, code: ((await res.json()) as { code?: string } | null)?.code };
}
const logIn = (token?: string, password = PASSWORD, ip?: string) =>
  call("/sign-in/email", { email: EMAIL, password }, token, ip);
const refused = { status: 403, code: "HUMAN_CHECK" };

describe("human check", () => {
  it("lets a person log in", async () => {
    await join(EMAIL);
    says({ success: true, hostname: "127.0.0.1" });
    expect((await logIn("token", PASSWORD, "203.0.113.7")).status).toBe(200);
    expect(cloudflare).toHaveBeenCalledWith(
      expect.objectContaining({ secret: "a-real-secret", response: "token", remoteip: "203.0.113.7" }),
    );
  });

  it("refuses without a token, with a wrong one, and with one of another website", async () => {
    await join(EMAIL);
    expect(await logIn()).toEqual(refused);
    expect(await logIn("x".repeat(2049))).toEqual(refused);
    expect(cloudflare).not.toHaveBeenCalled();
    says({ success: false, "error-codes": ["timeout-or-duplicate"] });
    expect(await logIn("used")).toEqual(refused);
    says({ success: true, hostname: "evil.example" });
    expect(await logIn("stolen")).toEqual(refused);
    expect(await call("/request-password-reset", { email: EMAIL })).toEqual(refused);
  });

  it("tries again once, and refuses when Cloudflare doesn't answer", async () => {
    await join(EMAIL);
    cloudflare.mockRejectedValueOnce(new Error("no connection"));
    cloudflare.mockImplementation(async () => Response.json({ success: true, hostname: "127.0.0.1" }));
    expect((await logIn("token")).status).toBe(200);
    const [first, second] = cloudflare.mock.calls.map(([body]) => body.idempotency_key);
    expect(first).toBe(second);
    cloudflare.mockImplementation(async () => new Response("", { status: 503 }));
    expect(await logIn("token")).toEqual(refused);
  });

  it("doesn't let a robot use up the tries of somebody else", async () => {
    await join(EMAIL);
    for (let i = 0; i < 12; i++) await logIn(undefined, "wrong password");
    says({ success: true, hostname: "127.0.0.1" });
    expect((await logIn("token")).status).toBe(200);
  });

  it("isn't asked when somebody joins with an invitation", async () => {
    const { POST } = await import("@/app/api/join/route");
    const { code } = await createInvitation(db(), { email: EMAIL });
    const body = { code, name: "Dara", password: PASSWORD, language: "en" };
    const res = await POST(jsonRequest("/api/join", body, { "x-forwarded-for": newVisitor() }));
    expect(await res.json()).toEqual({ ok: true, signedIn: true });
    expect(cloudflare).not.toHaveBeenCalled();
  });
});
