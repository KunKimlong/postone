import { build } from "esbuild";

// Bundles everything that runs without Next.js: the worker, the database changes and the invitation command.
// Packages stay outside, so node_modules must be next to dist/.

/**
 * Shared code also has functions for a web request (cookies, redirects). Outside Next.js they can't even be
 * loaded, and nothing here may call them. If the build says that a name is missing, code for a web request got
 * into the worker: move it out, or add the name.
 */
const WEB_ONLY = {
  "next/headers": ["cookies", "headers"],
  "next/navigation": ["notFound", "redirect"],
};

const noWebRequest = {
  name: "no-web-request",
  setup(b) {
    b.onResolve({ filter: /^next\// }, ({ path }) => ({ path, namespace: "web-only" }));
    b.onLoad({ filter: /.*/, namespace: "web-only" }, ({ path }) => {
      if (!WEB_ONLY[path]) return { errors: [{ text: `${path} works only in the web app` }] };
      const message = JSON.stringify(`${path} works only in the web app`);
      return {
        contents: WEB_ONLY[path].map((n) => `export function ${n}() { throw new Error(${message}); }`).join("\n"),
      };
    });
  },
};

await build({
  entryPoints: { worker: "src/worker/index.ts", migrate: "src/db/migrate.ts", invite: "src/cli/invite.ts" },
  outdir: "dist",
  outExtension: { ".js": ".mjs" },
  bundle: true,
  platform: "node",
  target: "node22",
  format: "esm",
  packages: "external",
  plugins: [noWebRequest],
  tsconfig: "tsconfig.json",
  logLevel: "info",
});
