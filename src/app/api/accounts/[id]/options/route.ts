import { accountOptions } from "@/core/accounts/accounts";
import { creatorRoute, uuid } from "@/core/http";

export const GET = creatorRoute<{ id: string }>(
  ({ creator, params }) => accountOptions(creator.workspace, uuid(params.id)),
  "accountOptions",
);
