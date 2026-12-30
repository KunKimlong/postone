import { parseArgs } from "node:util";
import { z } from "zod";
import { createInvitation, InvitationError, invitationLink } from "@/core/access/invitations";
import { closeDatabase, db } from "@/db";
import { env } from "@/server/env";

// pnpm invite name@example.com                  a creator, with a 14-day trial
// pnpm invite name@example.com --trial-days 60  a creator in the free beta
// pnpm invite name@example.com --admin          Long, without a trial end

const PROBLEMS = {
  accountExists: "This email already has an account.",
  noPlaces: "All 25 places are used. Wait until one is free.",
  invitationInvalid: "The invitation is not valid.",
};

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { admin: { type: "boolean", default: false }, "trial-days": { type: "string", default: "14" } },
  });
  const email = z.email().safeParse(positionals.find((p) => p !== "--"));
  const days = z.coerce.number().int().min(1).max(365).safeParse(values["trial-days"]);
  if (!email.success || !days.success) {
    throw new Error("Use: pnpm invite name@example.com [--admin] [--trial-days 14]");
  }
  const { code, expiresAt } = await createInvitation(db(), {
    email: email.data,
    role: values.admin ? "admin" : "creator",
    trialDays: days.data,
  });
  console.log(`\nInvitation for ${email.data}${values.admin ? " (admin)" : `, ${days.data}-day trial`}`);
  console.log(
    `Send this link. It works once, until ${expiresAt.toISOString().slice(0, 10)}, and is not shown again:\n`,
  );
  console.log(`${invitationLink(env().APP_URL, code)}\n`);
}

main()
  .catch((e: unknown) => {
    console.error(e instanceof InvitationError ? PROBLEMS[e.key] : e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => closeDatabase());
