import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Tests never post to a real account and never use a real key (Branch Rules, section 6).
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
    env: { POSTONE_CONNECTOR: "fake", UPLOAD_POST_API_KEY: "" },
  },
});
