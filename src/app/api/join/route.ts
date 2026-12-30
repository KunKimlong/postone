import { cookies } from "next/headers";
import { z } from "zod";
import { claimInvitation, InvitationError } from "@/core/access/invitations";
import { problem, refuseOtherSites, refuseTooMany } from "@/core/http";
import { auth, PASSWORD_MAX, PASSWORD_MIN } from "@/server/auth";
import { visitorAddress } from "@/server/limits";
import { log } from "@/server/log";

const schema = z.object({
  code: z.string().min(20).max(100),
  name: z.string().trim().min(1).max(100),
  password: z.string().min(PASSWORD_MIN).max(PASSWORD_MAX),
  language: z.enum(["km", "en"]),
});

/** Sign up with an invitation, then log in. The error keys are in messages/auth.*.json. */
export async function POST(request: Request) {
  const refused = refuseOtherSites(request);
  if (refused) return refused;

  const tooMany = await refuseTooMany("join", visitorAddress(request.headers), "tooManyTries");
  if (tooMany) return tooMany;

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    if (field === "password") return problem(400, "passwordLength", { min: PASSWORD_MIN, max: PASSWORD_MAX });
    return problem(400, field === "name" ? "nameMissing" : "invitationInvalid");
  }

  try {
    const { userId, email } = await claimInvitation(parsed.data);
    log.info({ userId }, "joined");
    (await cookies()).set("language", parsed.data.language, { maxAge: 31_536_000, sameSite: "lax", path: "/" });
    const signedIn = await auth().api.signInEmail({
      body: { email, password: parsed.data.password },
      headers: request.headers,
      asResponse: true,
    });
    const answer = Response.json({ ok: true, signedIn: signedIn.ok });
    for (const cookie of signedIn.headers.getSetCookie()) answer.headers.append("set-cookie", cookie);
    return answer;
  } catch (e) {
    if (e instanceof InvitationError) return problem(400, e.key);
    log.error({ err: e instanceof Error ? e.name : "unknown" }, "join failed");
    return problem(500, "somethingWrong");
  }
}
