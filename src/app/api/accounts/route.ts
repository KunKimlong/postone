import { connection } from "next/server";
import { accountsConfigured, getAccounts, isTestMode } from "@/core/accounts/accounts";
import { partnerError, refuseOtherSites } from "@/core/http";

export async function GET(request: Request) {
  await connection();
  const refused = refuseOtherSites(request);
  if (refused) return refused;

  if (!accountsConfigured()) return Response.json({ configured: false });
  try {
    return Response.json({ configured: true, testMode: isTestMode(), ...(await getAccounts()) });
  } catch (e) {
    return partnerError(e);
  }
}
