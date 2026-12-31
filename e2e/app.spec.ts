import { execFileSync } from "node:child_process";
import { createHash, createHmac } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { Client } from "pg";
import { FAKE_POSTS, testEnv } from "./env";

test.describe.configure({ mode: "serial" });

const PASSWORD = "a long test password";
const CREATOR = "creator@example.com";
const ADMIN = "admin@example.com";
const video = readFileSync("e2e/files/video.webm");
const SECRET = "SECRETWORD"; // must never be on the admin page

function invite(email: string, ...more: string[]) {
  const args = ["--conditions=react-server", "--import", "tsx", "src/cli/invite.ts", email, ...more];
  const out = execFileSync(process.execPath, args, { env: { ...process.env, ...testEnv }, encoding: "utf8" });
  return out.match(/http\S+/)![0];
}
const arrived = (word: string) =>
  existsSync(FAKE_POSTS)
    ? readdirSync(FAKE_POSTS)
        .filter((f) => f.endsWith(".json"))
        .map((f) => JSON.parse(readFileSync(path.join(FAKE_POSTS, f), "utf8")) as { platform: string; caption: string })
        .filter((p) => p.caption.includes(word))
        .map((p) => p.platform)
        .sort()
    : [];
async function query(sql: string, values: unknown[] = []) {
  const client = new Client({ connectionString: testEnv.DATABASE_URL });
  await client.connect();
  try {
    return (await client.query(sql, values)).rows;
  } finally {
    await client.end();
  }
}

/** The 6 numbers that an authenticator app shows. */
function phoneCode(secret: string) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bits = [...secret.replace(/\s|=/g, "")].map((c) => alphabet.indexOf(c).toString(2).padStart(5, "0")).join("");
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const hash = createHmac("sha1", key).update(counter).digest();
  const n = hash.readUInt32BE(hash[hash.length - 1] & 15) & 0x7fffffff;
  return String(n % 1_000_000).padStart(6, "0");
}

// Any mistake in the browser console fails the test. A refused answer (4xx) that a test asks for is no mistake.
let mistakes: string[] = [];
test.beforeEach(({ page }) => {
  mistakes = [];
  page.on("pageerror", (e) => mistakes.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error" && !/Failed to load resource/.test(m.text())) mistakes.push(m.text());
  });
});
test.afterEach(() => expect(mistakes).toEqual([]));

async function english(page: Page) {
  await page.context().addCookies([{ name: "language", value: "en", url: testEnv.APP_URL }]);
}
async function join(page: Page, link: string, name: string) {
  await page.goto(link);
  await page.getByLabel("Your name").fill(name);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
}
async function logIn(page: Page, email: string) {
  await english(page);
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
}
const card = (page: Page, text: string) => page.getByRole("article").filter({ hasText: text });

test("a visitor sees Khmer first, and can't open the app", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "km");
  await page.goto("/app");
  await expect(page).toHaveURL(/\/login/);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/login/);
});

test("join, connect, upload and post now", async ({ page }) => {
  await english(page);
  const link = invite(CREATOR);
  await join(page, link, "Test Creator");
  await expect(page).toHaveURL(/\/app$/);
  await expect(page.getByRole("heading", { name: "Hello, Test Creator" })).toBeVisible();
  await expect(page.getByText("Test mode: nothing is really posted.")).toBeVisible();

  await page.goto("/app/accounts");
  for (const [platform, account] of [
    ["TikTok", "Fake TikTok"],
    ["YouTube", "Fake YouTube"],
    ["Facebook Page", "Use Fake Page 2"],
    ["Telegram", "Fake @testchannel"],
  ]) {
    if (platform === "Telegram") {
      await page.getByRole("button", { name: "Connect Telegram", exact: true }).click();
      const token = page.getByLabel("Token of your bot");
      const check = page.getByRole("button", { name: "Check and connect" });
      await page.getByLabel("Your channel or group").fill("@testchannel");
      await token.fill("wrong");
      await check.click();
      await expect(page.getByText("Telegram doesn't know this token.")).toBeVisible();
      await token.fill("123456:a-made-up-token");
      await check.click();
    } else {
      await page.getByRole("button", { name: `Connect ${platform}`, exact: true }).click();
    }
    await expect(page.getByText("The account is connected.")).toBeVisible();
    await expect(page.getByText(account, { exact: true })).toBeVisible();
  }
  // Two Pages: none is used before the creator chooses.
  const firstPage = page.getByRole("checkbox", { name: "Use Fake Page 1" });
  await expect(firstPage).not.toBeChecked();
  await firstPage.click();
  await expect(firstPage).toBeChecked();
  // A problem in the address is shown with our own words, and nothing else can be put there.
  await page.goto("/app/accounts?problem=connectCancelled");
  await expect(page.getByText("You didn't allow PostOne, so nothing is connected.")).toBeVisible();
  await page.goto("/app/accounts?problem=evil");
  await expect(page.getByRole("heading", { name: "Accounts" })).toBeVisible();

  await page.goto("/app/posts/new");
  const send = page.getByRole("button", { name: "Post now" });
  await expect(send).toBeDisabled();

  // 25 MB in 3 parts, straight to the storage. The connection breaks once in the middle.
  let broken = 0;
  await page.route(/partNumber=2/, (route) => (broken++ === 0 ? route.abort("connectionreset") : route.continue()));
  const big = Buffer.concat([video, Buffer.alloc(25 * 1024 * 1024 - video.length)]);
  await page.locator('input[type="file"]').setInputFiles({ name: "video.webm", mimeType: "video/webm", buffer: big });
  await expect(page.getByText("Uploaded")).toBeVisible({ timeout: 60_000 });
  expect(broken).toBeGreaterThan(1);

  await page.getByLabel("Caption").fill(`${SECRET} សួស្តី now`);
  await page.getByRole("checkbox", { name: /Fake TikTok/ }).click();
  await page.getByRole("checkbox", { name: /Fake YouTube/ }).click();
  await page.getByRole("checkbox", { name: /Fake Page 1/ }).click();
  await expect(page.getByRole("checkbox", { name: /Fake Page 2/ })).toHaveCount(0);

  // Nothing is chosen for the creator.
  await expect(page.getByText("This will be posted to the TikTok account Fake TikTok.")).toBeVisible();
  const tiktok = page.getByLabel("Who can see it on TikTok?");
  await expect(tiktok).toHaveValue("");
  await expect(page.getByRole("checkbox", { name: "Comment" })).not.toBeChecked();
  await expect(send).toBeDisabled();

  // TikTok's rules for advertising: a switch that is off, then at least one choice, and never "Only me" for a brand.
  const promotes = page.getByRole("switch", { name: "This post promotes something" });
  const own = page.getByRole("checkbox", { name: "Your brand" });
  const brand = page.getByRole("checkbox", { name: "Branded content" });
  const onlyMe = tiktok.getByRole("option", { name: "Only me" });
  await expect(promotes).not.toBeChecked();
  await expect(brand).toHaveCount(0);
  await promotes.click();
  await expect(page.getByText("You need to indicate if your content promotes").first()).toBeVisible();
  await own.click();
  await expect(page.getByText("labeled as “Promotional content”")).toBeVisible();
  await brand.click();
  await expect(page.getByText("labeled as “Paid partnership”")).toBeVisible();
  await expect(page.getByText("labeled as “Promotional content”")).toHaveCount(0);
  await expect(page.getByText("Branded Content Policy")).toBeVisible();
  await expect(onlyMe).toBeDisabled();
  await expect(page.getByText("Branded content visibility cannot be set to private.")).toBeVisible();
  await brand.click();
  await tiktok.selectOption({ label: "Only me" });
  await expect(brand).toBeDisabled();
  await promotes.click();
  await expect(own).toHaveCount(0);

  await page.getByLabel("Title on YouTube").fill(`${SECRET} title`);
  await page
    .getByRole("group", { name: "Who can see it on YouTube?" })
    .getByRole("radio", { name: "Everyone" })
    .click();
  await page.getByRole("group", { name: "Does a brand pay you" }).getByRole("radio", { name: "No" }).click();
  await expect(send).toBeDisabled();
  await page.getByRole("group", { name: "made for children" }).getByRole("radio", { name: "No" }).click();
  await send.dblclick();

  await expect(page).toHaveURL(/\/app\/posts/);
  const post = card(page, "now");
  await expect(post.getByText("Posted", { exact: true })).toHaveCount(3, { timeout: 75_000 });
  await expect(post.getByRole("link", { name: /Open the post/ })).toHaveCount(2);
  await expect(post.getByText(/Only you can see it/)).toBeVisible(); // a private TikTok post has no link
  expect(arrived(SECRET)).toEqual(["facebook", "tiktok", "youtube"]);

  // The invitation is used.
  await page.context().clearCookies();
  await english(page);
  await page.goto(link);
  await expect(page.getByText("This link doesn't work")).toBeVisible();
});

test("photos, a schedule, another time, cancel, and a failure", async ({ page }) => {
  await logIn(page, CREATOR);
  await expect(page).toHaveURL(/\/app$/);

  await page.goto("/app/posts/new");
  await page.getByRole("radio", { name: "Photos" }).click();
  await page.locator('input[type="file"]').setInputFiles(["e2e/files/photo.jpg", "e2e/files/photo.jpg"]);
  await expect(page.getByText("Uploaded")).toBeVisible();
  await page.getByLabel("Caption").fill("planned photos");
  await expect(page.getByRole("checkbox", { name: /Fake YouTube/ })).toBeDisabled();
  await page.getByRole("checkbox", { name: /Fake Page 1/ }).click();
  await page.getByRole("radio", { name: "Schedule" }).click();
  const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
  await page.getByLabel("Date and time in Phnom Penh").fill(`${inDays(3)}T09:30`);
  await page.getByRole("button", { name: "Schedule the post" }).click();
  const planned = card(page, "planned photos");
  await expect(planned.getByText("Scheduled", { exact: true })).toBeVisible();
  await planned.getByRole("button", { name: /Change the time/ }).click();
  await planned.getByLabel("New date and time in Phnom Penh").fill(`${inDays(5)}T18:00`);
  await planned.getByRole("button", { name: "Save the time" }).click();
  await expect(planned.getByRole("button", { name: /Change the time/ })).toBeVisible();
  // 18:00 in Phnom Penh is 11:00 UTC, wherever the phone is.
  const [row] = await query("select run_at from post_target where status = 'SCHEDULED'");
  expect(row.run_at.toISOString()).toBe(`${inDays(5)}T11:00:00.000Z`);
  await planned.getByRole("button", { name: /Cancel the post/ }).click();
  await planned.getByRole("button", { name: "Yes, cancel it" }).click();
  await expect(planned.getByText("Cancelled", { exact: true })).toBeVisible();

  await page.goto("/app/posts/new");
  await page.getByRole("radio", { name: "Text" }).click();
  await page.getByRole("textbox", { name: "Text" }).fill("refused #fail");
  await page.getByRole("checkbox", { name: /@testchannel/ }).click();
  await page.getByRole("button", { name: "Post now" }).click();
  const refused = card(page, "refused");
  await expect(refused.getByText("Failed", { exact: true })).toBeVisible({ timeout: 75_000 });
  await expect(refused.getByText(/The platform refused this post/)).toBeVisible();
  expect(arrived("planned photos")).toEqual([]);
});

test("the admin needs the phone code, and never sees the content of a post", async ({ page }) => {
  await english(page);
  await join(page, invite(ADMIN, "--admin"), "Test Admin");
  await expect(page).toHaveURL(/\/(app|admin)/);
  await page.goto("/admin");
  await expect(page).toHaveURL(/two-factor/);
  await page.getByLabel("Your password").fill(PASSWORD);
  await page.getByRole("button", { name: "Continue" }).click();
  const secret = await page.locator("code").innerText();
  await page.getByLabel("Code from the app").fill(phoneCode(secret));
  await page.getByRole("button", { name: "Turn it on" }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByText(CREATOR).first()).toBeVisible();
  for (const address of ["/admin", "/admin/posts", "/admin/payments", "/admin/invitations", "/admin/emails"]) {
    await page.goto(address);
    await expect(page.getByRole("heading").first()).toBeVisible();
    expect(await page.content(), address).not.toMatch(new RegExp(`${SECRET}|planned photos|refused #fail`));
  }

  // Next time, the password alone isn't enough.
  await page.context().clearCookies();
  await logIn(page, ADMIN);
  await expect(page.getByRole("heading", { name: "Enter the code" })).toBeVisible();
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/login/);
});

test("a creator can't open the admin page", async ({ page }) => {
  await logIn(page, CREATOR);
  await expect(page).toHaveURL(/\/app$/);
  const answer = await page.goto("/admin");
  expect(answer?.status()).toBe(404);
});

test("without keys, YouTube and Facebook are still shown, and say what is missing", async ({ page }) => {
  await page.route("**/api/accounts", (route) =>
    route.fulfill({ json: { connectable: ["telegram"], tiktokOnlyPrivate: true, testMode: false, accounts: [] } }),
  );
  await logIn(page, CREATOR);
  await expect(page).toHaveURL(/\/app$/);
  await page.goto("/app/accounts");
  for (const platform of ["TikTok", "YouTube", "Facebook Page"]) {
    await expect(page.getByRole("button", { name: `Connect ${platform}`, exact: true })).toBeDisabled();
    await expect(page.getByText(`PostOne has no ${platform} key yet.`)).toBeVisible();
  }
  // Telegram needs no key of ours.
  await expect(page.getByRole("button", { name: "Connect Telegram", exact: true })).toBeEnabled();
  await page.screenshot({ path: "test-results/accounts-without-keys.png", fullPage: true });
});

test("an app may read the posts only after the creator allows it, and the creator can remove it", async ({
  page,
  request,
}) => {
  // The real way needs a website for the app, so this one is written into the database.
  await query(
    `insert into oauth_client (id, client_id, name, redirect_uris, scopes, token_endpoint_auth_method, grant_types, response_types, require_pkce, created_at, updated_at)
     values ('test', 'test-app', 'Test app', $1, $2, 'none', '{authorization_code,refresh_token}', '{code}', true, now(), now())`,
    [[`${testEnv.APP_URL}/data-deletion`], ["posts:read", "offline_access"]],
  );
  await query("insert into oauth_client_resource (id, client_id, resource_id) values ('test', 'test-app', $1)", [
    `${testEnv.APP_URL}/api/mcp`,
  ]);
  const verifier = "a-made-up-secret-that-is-long-enough-for-this-test";
  const question = new URLSearchParams({
    response_type: "code",
    client_id: "test-app",
    redirect_uri: `${testEnv.APP_URL}/data-deletion`,
    scope: "posts:read offline_access",
    resource: `${testEnv.APP_URL}/api/mcp`,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
  });
  await english(page);
  await page.goto(`/api/auth/oauth2/authorize?${question}`);
  await expect(page).toHaveURL(/\/login\?/);
  await page.getByLabel("Email").fill(CREATOR);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByRole("heading", { name: "Let this app read your posts?" })).toBeVisible();
  await expect(page.getByText(`Test app wants to read your PostOne account: ${CREATOR}`)).toBeVisible();
  mkdirSync("test-results/pages", { recursive: true });
  await page.setViewportSize({ width: 360, height: 740 });
  await page.screenshot({ path: "test-results/pages/en-connect-app.png", fullPage: true });
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(wide).toBeLessThanOrEqual(0);
  await page.getByRole("button", { name: "Allow", exact: true }).click();
  await expect(page).toHaveURL(/data-deletion\?.*code=/);

  const code = new URL(page.url()).searchParams.get("code")!;
  // The app has none of the creator's cookies.
  const answer = await request.post("/api/auth/oauth2/token", {
    form: {
      grant_type: "authorization_code",
      client_id: "test-app",
      redirect_uri: `${testEnv.APP_URL}/data-deletion`,
      resource: `${testEnv.APP_URL}/api/mcp`,
      code_verifier: verifier,
      code,
    },
  });
  expect(answer.status(), await answer.text()).toBe(200);
  const { access_token } = await answer.json();
  const ask = () =>
    request.post("/api/mcp", {
      headers: { authorization: `Bearer ${access_token}`, accept: "application/json, text/event-stream" },
      data: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "list_posts", arguments: {} } },
    });
  const read = await ask();
  expect(read.status()).toBe(200);
  expect(await read.text()).toContain(SECRET);

  await page.goto("/app/settings");
  await expect(page.getByLabel("Address for your AI app")).toHaveValue(`${testEnv.APP_URL}/api/mcp`);
  await page.getByRole("button", { name: "Remove Test app" }).click();
  await page.getByRole("button", { name: "Yes, remove" }).click();
  await expect(page.getByText("Test app is removed.")).toBeVisible();
  expect((await ask()).status()).toBe(401);
});

test("every page fits a small phone, in both languages", async ({ page }) => {
  await logIn(page, CREATOR);
  await expect(page).toHaveURL(/\/app$/);
  await page.setViewportSize({ width: 360, height: 740 });
  mkdirSync("test-results/pages", { recursive: true });
  const pages = ["/", "/terms", "/privacy", "/data-deletion", "/app", "/app/posts/new", "/app/posts", "/app/accounts"];
  for (const language of ["km", "en"]) {
    await page.context().addCookies([{ name: "language", value: language, url: testEnv.APP_URL }]);
    for (const address of [...pages, "/app/settings"]) {
      await page.goto(address, { waitUntil: "networkidle" });
      await expect(page.locator("html"), address).toHaveAttribute("lang", language);
      const { wide, text } = await page.evaluate(() => ({
        wide: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        text: document.body.innerText,
      }));
      expect(wide, `${language} ${address} is too wide`).toBeLessThanOrEqual(0);
      // A missing text shows its key.
      expect(text, address).not.toMatch(
        /\b(home|compose|posts|accounts|settings|site|pages|problems|reasons|apps)\.\w+/,
      );
      const name = `${language}${address.replaceAll("/", "-")}`;
      await page.screenshot({ path: `test-results/pages/${name}.png`, fullPage: true });
    }
  }
});

test("delete my account leaves nothing", async ({ page }) => {
  await logIn(page, CREATOR);
  await expect(page).toHaveURL(/\/app$/);
  await page.goto("/app/settings");
  await page.getByRole("button", { name: "Delete my account…" }).click();
  await page.getByLabel("Write your password to confirm").fill("wrong password");
  await page.getByRole("button", { name: "Delete everything" }).click();
  await expect(page.getByRole("alert").filter({ hasText: /password/i })).toBeVisible();
  await page.getByLabel("Write your password to confirm").fill(PASSWORD);
  await page.getByRole("button", { name: "Delete everything" }).click();
  await expect(page.getByText("Your account is being deleted.")).toBeVisible();
  await page.goto("/app");
  await expect(page).toHaveURL(/\/login/);
  // The worker does it within a minute.
  await expect
    .poll(async () => (await query('select 1 from "user" where email = $1', [CREATOR])).length, { timeout: 80_000 })
    .toBe(0);
  expect(await query("select 1 from post union all select 1 from media_asset")).toEqual([]);
});
