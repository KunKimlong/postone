import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Tests never post to a real account and never use a real key (Branch Rules, section 6).
// They need PostgreSQL and Redis (pnpm db:up), but use their own databases: postone_test_1 to _4.
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      // `server-only` stops a file from reaching the browser. Tests run on the server side anyway.
      "server-only": fileURLToPath(new URL("./src/test/empty.ts", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    globalSetup: ["src/test/global-setup.ts"],
    setupFiles: ["src/test/setup.ts"],
    maxWorkers: 4,
    env: {
      POSTONE_CONNECTOR: "fake",
      TIKTOK_CLIENT_KEY: "",
      GOOGLE_CLIENT_ID: "",
      FACEBOOK_APP_ID: "",
      RESEND_API_KEY: "",
      TELEGRAM_BOT_TOKEN: "",
    },
  },
});
