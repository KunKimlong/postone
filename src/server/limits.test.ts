import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Creator } from "@/core/access/session";
import { creatorRoute } from "@/core/http";
import { proxy } from "@/proxy";
import { clearLimits, jsonRequest, newVisitor } from "@/test/login";
import { countRequest, LIMITS, visitorAddress } from "./limits";
import { closeRateLimit } from "./rate-limit";

let userId = "one";
vi.mock("@/core/access/session", () => ({ getCreator: async () => ({ userId }) as Creator }));

beforeEach(clearLimits);
afterAll(closeRateLimit);

/** Uses up everything that is allowed. */
const useUp = (name: keyof typeof LIMITS, who: string) =>
  Promise.all(Array.from({ length: LIMITS[name].max }, () => countRequest(name, who)));

describe("limit for every page and API call", () => {
  const visit = (path: string, ip: string) =>
    proxy(new NextRequest(`http://127.0.0.1:5000${path}`, { headers: { "x-forwarded-for": ip } }));

  it("stops one address, and nobody else", async () => {
    const [ip, other] = [newVisitor(), newVisitor()];
    expect((await visit("/login", ip)).status).toBe(200);
    await useUp("everything", ip);

    const api = await visit("/api/posts", ip);
    expect(api.status).toBe(429);
    expect(Number(api.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(await api.json()).toEqual({ error: { key: "tooManyRequests" } });
    const page = await visit("/login", ip);
    expect(page.status).toBe(429);
    expect(await page.text()).toContain("Too many requests");

    expect((await visit("/login", other)).status).toBe(200);
  });
});

describe("limit of one route", () => {
  const call = (route: ReturnType<typeof creatorRoute<Record<string, never>>>) =>
    route(jsonRequest("/api/x", {}), { params: Promise.resolve({}) });

  it("counts per user and per kind of route", async () => {
    const run = vi.fn(async () => ({ ok: true }));
    const newPost = creatorRoute(run, "newPost");
    userId = "one";
    await useUp("newPost", "one");
    const refused = await call(newPost);
    expect(refused.status).toBe(429);
    expect(refused.headers.get("retry-after")).toBeTruthy();
    expect(run).not.toHaveBeenCalled();

    expect((await call(creatorRoute(run))).status).toBe(200);
    userId = "two";
    expect((await call(newPost)).status).toBe(200);
  });
});

it("knows the address of a visitor", () => {
  const of = (ip?: string) => visitorAddress(new Headers(ip ? { "x-forwarded-for": ip } : {}));
  expect(of()).toBe("local");
  expect(of("203.0.113.7")).toBe("203.0.113.7");
  expect(of("::ffff:203.0.113.7")).toBe("203.0.113.7");
  expect(of("1.1.1.1, 203.0.113.7")).toBe("203.0.113.7"); // only the last one is from our own proxy
  // One home is one address, however it is written.
  expect(of("2001:db8:1:2:aaaa::1")).toBe("2001:db8:1:2::/64");
  expect(of("2001:0DB8:0001:0002:bbbb:0:0:9")).toBe("2001:db8:1:2::/64");
  expect(of("2001:db8::1")).toBe("2001:db8:0:0::/64");
  expect(of("::1")).toBe("0:0:0:0::/64");
});
