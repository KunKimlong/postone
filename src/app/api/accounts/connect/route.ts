import { accountsConfigured, startConnect } from "@/core/accounts/accounts";
import { noKey, partnerError, refuseOtherSites } from "@/core/http";

export async function POST(request: Request) {
  const refused = refuseOtherSites(request);
  if (refused) return refused;
  if (!accountsConfigured()) return noKey();

  try {
    const returnUrl = new URL("/accounts", request.url).toString();
    return Response.json(await startConnect(returnUrl));
  } catch (e) {
    return partnerError(e);
  }
}
