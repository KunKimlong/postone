import { build } from "esbuild";
import { expect, it } from "vitest";

// The worker runs without Next.js. One import of a web file is enough to stop it from starting.
it("the worker loads no web code", async () => {
  const { outputFiles } = await build({
    entryPoints: ["src/worker/index.ts"],
    bundle: true,
    platform: "node",
    format: "esm",
    packages: "external",
    tsconfig: "tsconfig.json",
    write: false,
  });
  const packages = [...outputFiles[0].text.matchAll(/from "([^"]+)"/g)].map((m) => m[1]);
  expect(packages).toContain("bullmq");
  expect(packages.filter((p) => /^(next|react)/.test(p))).toEqual([]);
});
