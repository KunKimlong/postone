import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Branch rule 8: Next.js must not create tool files in this repository.
  agentRules: false,
  experimental: { agentUpgrade: false },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  redirects() {
    // The dashboard is the start page until there is a landing page.
    return [{ source: "/", destination: "/dashboard", permanent: false }];
  },
};

export default nextConfig;
