// Which databases the tests use. Never the one with your own data: each name gets "_test_1" to "_test_4".

const server = process.env.DATABASE_URL ?? "postgres://postone:postone-local-only@127.0.0.1:5440/postone";
const admin =
  process.env.ADMIN_DATABASE_URL ?? "postgres://postone_admin:postone-admin-local-only@127.0.0.1:5440/postone";
const redis = process.env.REDIS_URL ?? "redis://127.0.0.1:6390";

export const WORKERS = 4;

// Two test runs at the same time need different names: TEST_RUN=b pnpm test
const run = (process.env.TEST_RUN ?? "").replace(/[^a-z0-9]/g, "");
const prefix = run ? `postone_test_${run}` : "postone_test";
const firstRedis = run ? 4 : 10;

const withName = (url: string, name: string) => {
  const u = new URL(url);
  u.pathname = `/${name}`;
  return u.toString();
};

export const serverUrl = server;
export const testUrls = (n: number | "template") => ({
  name: `${prefix}_${n}`,
  database: withName(server, `${prefix}_${n}`),
  admin: withName(admin, `${prefix}_${n}`),
  redis: `${redis.replace(/\/\d*$/, "")}/${firstRedis + (n === "template" ? 0 : n)}`,
});
