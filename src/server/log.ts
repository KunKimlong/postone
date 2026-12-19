import "server-only";

import pino from "pino";

// Log only IDs, platform, status and error code. Never a caption, title, file, link or key
// (Architecture, section 10). The paths below are removed in case one slips in.

export const log = pino({
  level: process.env.LOG_LEVEL ?? "info",
  base: { app: "postone" },
  redact: {
    paths: [
      "caption",
      "*.caption",
      "title",
      "*.title",
      "options",
      "*.options",
      "link",
      "*.link",
      "body",
      "*.body",
      "headers.authorization",
      "*.headers.authorization",
      "apiKey",
      "*.apiKey",
      "botToken",
      "*.botToken",
      "password",
      "*.password",
    ],
    censor: "[removed]",
  },
});
