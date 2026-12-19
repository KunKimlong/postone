import { accountsConfigured, connectTelegram, telegramSchema } from "@/core/accounts/accounts";
import { badRequest, noKey, partnerError, refuseOtherSites } from "@/core/http";

export async function POST(request: Request) {
  const refused = refuseOtherSites(request);
  if (refused) return refused;
  if (!accountsConfigured()) return noKey();

  const parsed = telegramSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return badRequest(parsed.error.issues[0]?.message ?? "Check the form.");

  try {
    // The bot token goes straight to Upload-Post. PostOne doesn't keep or log it.
    await connectTelegram(parsed.data);
    return Response.json({ ok: true });
  } catch (e) {
    return partnerError(e);
  }
}
