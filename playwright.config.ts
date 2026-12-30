import { defineConfig, devices } from "@playwright/test";
import { PORT } from "./e2e/env";

// The whole app in a real browser, at phone size, with the fake platform.
// Run: pnpm db:up, pnpm build, pnpm test:browser
export default defineConfig({
  testDir: "e2e",
  outputDir: "test-results",
  workers: 1, // one story, one database
  timeout: 120_000,
  expect: { timeout: 15_000 },
  reporter: [["list"]],
  use: {
    ...devices["Pixel 7"],
    baseURL: `http://127.0.0.1:${PORT}`,
    locale: "en-US",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "npx tsx e2e/server.ts",
    // The worker must be ready too, not only the pages.
    url: `http://127.0.0.1:${PORT}/api/health`,
    timeout: 60_000,
    reuseExistingServer: false,
  },
});
