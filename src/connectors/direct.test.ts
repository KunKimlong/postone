import { afterEach, expect, it, vi } from "vitest";

afterEach(() => vi.unstubAllEnvs());

it("real mode: only the platforms with keys, and each one goes to its own page", async () => {
  vi.stubEnv("POSTONE_CONNECTOR", "direct");
  vi.stubEnv("GOOGLE_CLIENT_ID", "id");
  vi.stubEnv("GOOGLE_CLIENT_SECRET", "secret");
  vi.stubEnv("FACEBOOK_APP_ID", "app");
  vi.stubEnv("FACEBOOK_APP_SECRET", ""); // half filled in: not ready
  vi.resetModules();
  const { connector, ConnectorError } = await import("@/connectors");
  expect(connector.platforms()).toEqual(["youtube", "telegram"]); // Telegram needs no key of ours
  const start = { state: "s", verifier: "v", redirectUri: "http://127.0.0.1:5000/api/connect/x" };
  expect(connector.connectUrl("youtube", start)).toMatch(/^https:\/\/accounts\.google\.com\//);
  expect(() => connector.connectUrl("telegram", start)).toThrow(ConnectorError);
});
