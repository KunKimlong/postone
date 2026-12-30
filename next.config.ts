import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const isDev = process.env.NODE_ENV === "development";

/** Files go from the browser straight to storage, so the browser must be allowed to call it. */
function storageOrigins(): string {
  const origins = ["https://*.r2.cloudflarestorage.com"];
  if (process.env.STORAGE_ENDPOINT) origins.push(new URL(process.env.STORAGE_ENDPOINT).origin);
  return origins.join(" ");
}

/** On your own computer: log in works only on the address in APP_URL, so localhost goes there. */
function localhostRedirect() {
  const url = process.env.APP_URL ?? "http://127.0.0.1:5000";
  if (new URL(url).hostname !== "127.0.0.1") return [];
  return [
    {
      source: "/:path*",
      has: [{ type: "host" as const, value: "localhost" }],
      destination: `${new URL(url).origin}/:path*`,
      permanent: false,
    },
  ];
}

/** The robot check on the log in screens. */
const TURNSTILE = "https://challenges.cloudflare.com";

const contentSecurityPolicy = [
  "default-src 'self'",
  // Next.js starts each page with small inline scripts.
  `script-src 'self' 'unsafe-inline' ${TURNSTILE}${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:", // blob: is the preview of a photo or video before it is uploaded
  "media-src 'self' blob:",
  "font-src 'self'",
  `connect-src 'self' ${storageOrigins()}${isDev ? " ws:" : ""}`,
  `frame-src ${TURNSTILE}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  // Branch rule 8: Next.js must not create tool files in this repository.
  agentRules: false,
  experimental: { agentUpgrade: false },
  poweredByHeader: false,
  // The server image sets this. A normal build on Windows can't make the links that it needs.
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  redirects() {
    // The first addresses of the dashboard.
    return [
      ...localhostRedirect(),
      { source: "/dashboard", destination: "/app", permanent: false },
      { source: "/accounts", destination: "/app/accounts", permanent: false },
      { source: "/compose", destination: "/app/posts/new", permanent: false },
    ];
  },
  headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: contentSecurityPolicy },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          // Browsers ignore this on http, so it does nothing on your own computer.
          { key: "Strict-Transport-Security", value: "max-age=31536000" },
        ],
      },
    ];
  },
};

export default createNextIntlPlugin("./src/i18n/request.ts")(nextConfig);
