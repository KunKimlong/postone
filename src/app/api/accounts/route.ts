import { listAccounts } from "@/core/accounts/accounts";
import { creatorRoute } from "@/core/http";

export const GET = creatorRoute(({ creator }) => listAccounts(creator.workspace.id));
