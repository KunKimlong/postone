import "server-only";

import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { count, gt } from "drizzle-orm";
import { db, schema } from "@/db";
import { after, DAY } from "@/lib/time";
import { env } from "@/server/env";
import { log } from "@/server/log";
import { writeEmail, type EmailKind, type EmailText, type EmailValues, type Language } from "./texts";

export type { EmailKind, EmailValues } from "./texts";

// Every email goes through this file, so changing the email service changes only this file (Email, section 3).

const TIMEOUT_MS = 15_000;

const escapeHtml = (text: string) =>
  text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

function asText({ lines, button }: EmailText): string {
  return [...lines, ...(button ? [`${button.label}: ${button.link}`] : []), "PostOne"].join("\n\n");
}

function asHtml({ lines, button }: EmailText, language: Language): string {
  const body = lines.map((l) => `<p style="margin:0 0 14px">${escapeHtml(l)}</p>`).join("");
  const link = button
    ? `<p style="margin:22px 0"><a href="${escapeHtml(button.link)}" style="background:#7c3aed;color:#ffffff;padding:12px 20px;border-radius:10px;text-decoration:none;font-weight:bold">${escapeHtml(button.label)}</a></p>`
    : "";
  return `<!doctype html><html lang="${language}"><body style="margin:0;padding:24px;background:#f5f4f8;color:#15132b;font-family:sans-serif;font-size:16px;line-height:1.6"><div style="max-width:520px;margin:0 auto;background:#ffffff;padding:24px;border-radius:14px">${body}${link}<p style="margin:22px 0 0;color:#5e5b73">PostOne</p></div></body></html>`;
}

/** Returns what went wrong, or null. Never includes the text of the email or the address. */
async function deliver(kind: EmailKind, to: string, language: Language, text: EmailText): Promise<string | null> {
  const { RESEND_API_KEY, EMAIL_FROM, NODE_ENV } = env();
  if (!RESEND_API_KEY) {
    if (NODE_ENV === "production") return "RESEND_API_KEY is not set";
    // On your own computer and in tests: a file instead of a real email.
    const folder = path.resolve(/* turbopackIgnore: true */ process.env.EMAIL_OUTBOX_DIR ?? ".data/emails");
    await mkdir(folder, { recursive: true });
    const file = path.join(folder, `${Date.now()}-${kind}-${randomUUID().slice(0, 8)}.txt`);
    await writeFile(file, `To: ${to}\nSubject: ${text.subject}\n\n${asText(text)}\n`);
    log.info({ kind, file }, "email written to a file");
    return null;
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: EMAIL_FROM,
      to: [to],
      subject: text.subject,
      text: asText(text),
      html: asHtml(text, language),
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (res.ok) return null;
  const name = ((await res.json().catch(() => null)) as { name?: unknown } | null)?.name;
  return `Resend ${res.status}${typeof name === "string" ? ` ${name.slice(0, 60)}` : ""}`;
}

/** Sends one email and writes down that it was sent, without its text. Never throws. */
export async function sendEmail<K extends EmailKind>(
  kind: K,
  to: string,
  language: Language,
  values: EmailValues[K],
): Promise<boolean> {
  let problem: string | null;
  try {
    problem = await deliver(kind, to, language, writeEmail(kind, language, values));
  } catch (e) {
    problem = e instanceof Error ? e.name : "unknown";
  }
  if (problem) log.warn({ kind, problem }, "email not sent");
  try {
    await db().insert(schema.emailDelivery).values({ kind, toEmail: to, ok: !problem, problem });
  } catch (e) {
    log.error({ kind, err: e instanceof Error ? e.name : "unknown" }, "email not written down");
  }
  return !problem;
}

/** All kinds together: the free plan allows 100 a day (Email, section 4). */
export async function emailsSentLastDay(): Promise<number> {
  const [row] = await db()
    .select({ n: count() })
    .from(schema.emailDelivery)
    .where(gt(schema.emailDelivery.createdAt, after(new Date(), -DAY)));
  return row?.n ?? 0;
}
