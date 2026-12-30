import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db, schema } from "@/db";
import { REASONS } from "@/lib/reasons";
import { emptyDatabase } from "@/test/data";
import { emailsSentLastDay, sendEmail } from ".";
import { writeEmail, type EmailKind, type EmailValues } from "./texts";

const VALUES: { [K in EmailKind]: EmailValues[K] } = {
  invitation: { link: "https://postone.test/join?code=abc" },
  reset: { link: "https://postone.test/reset-password?token=abc" },
  failures: {
    items: REASONS.map((reason) => ({ platform: "facebook" as const, at: new Date("2026-06-01T02:30:00Z"), reason })),
    link: "https://postone.test/app/posts",
  },
  trial_ending: { endsAt: new Date("2026-06-01T02:30:00Z") },
  access_ended: {},
  account_deleted: {},
};
const KINDS = Object.keys(VALUES) as EmailKind[];

beforeEach(emptyDatabase);
afterEach(() => vi.unstubAllGlobals());

describe("email", () => {
  it("has words for every kind in both languages", () => {
    for (const kind of KINDS) {
      for (const language of ["km", "en"] as const) {
        const { subject, lines } = writeEmail(kind, language, VALUES[kind]);
        const all = [subject, ...lines].join(" ");
        expect(subject.length, `${kind} ${language}`).toBeGreaterThan(5);
        expect(all).not.toMatch(/undefined|null|Invalid Date|\[object/);
        expect(/[\u1780-\u17ff]/.test(all), `${kind} ${language}`).toBe(language === "km");
      }
    }
  });

  it("writes a file instead of sending, and writes down only the kind and the address", async () => {
    expect(await sendEmail("invitation", "new@example.com", "en", VALUES.invitation)).toBe(true);
    const folder = process.env.EMAIL_OUTBOX_DIR!;
    const files = readdirSync(folder).filter((f) => f.includes("invitation"));
    expect(files).toHaveLength(1);
    expect(readFileSync(path.join(folder, files[0]), "utf8")).toContain(VALUES.invitation.link);

    const [row] = await db().select().from(schema.emailDelivery);
    expect(row).toMatchObject({ kind: "invitation", toEmail: "new@example.com", ok: true, problem: null });
    expect(JSON.stringify(row)).not.toContain("abc");
    expect(await emailsSentLastDay()).toBe(1);
  });

  it("never throws, and writes down the problem", async () => {
    const outbox = process.env.EMAIL_OUTBOX_DIR;
    process.env.EMAIL_OUTBOX_DIR = path.join(process.cwd(), "package.json"); // a file, so no folder can be made here
    try {
      expect(await sendEmail("access_ended", "a@example.com", "km", {})).toBe(false);
    } finally {
      process.env.EMAIL_OUTBOX_DIR = outbox;
    }
    const [row] = await db().select().from(schema.emailDelivery);
    expect(row.ok).toBe(false);
    expect(row.problem).toBeTruthy();
  });
});
