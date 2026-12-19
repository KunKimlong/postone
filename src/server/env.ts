import "server-only";

import { z } from "zod";

// Settings from the environment, checked once. A wrong setting stops the app with a clear message.
// Read lazily, so `next build` works without a database.

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  REDIS_URL: z.url({ protocol: /^rediss?$/ }),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug"]).default("info"),

  POSTONE_CONNECTOR: z.enum(["upload-post", "fake"]).default("upload-post"),
  UPLOAD_POST_API_KEY: z.string().optional(),
  UPLOAD_POST_PROFILE: z.string().default("postone-test"),

  // Cloudflare R2 (task B5). Optional until uploads use it.
  R2_ACCOUNT_ID: z.string().optional(),
  R2_ACCESS_KEY_ID: z.string().optional(),
  R2_SECRET_ACCESS_KEY: z.string().optional(),
  R2_BUCKET: z.string().optional(),
});

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;

export function env(): Env {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    // Names only, never values: a value may be a key.
    const names = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new Error(`These settings are missing or wrong: ${names}. See .env.example.`);
  }
  cached = parsed.data;
  return cached;
}
