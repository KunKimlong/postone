import { z } from "zod";
import { disconnectAccount, setInUse } from "@/core/accounts/accounts";
import { creatorRoute, readJson, uuid } from "@/core/http";

type Params = { id: string };

export const PATCH = creatorRoute<Params>(async ({ request, creator, params }) => {
  const { inUse } = await readJson(request, z.object({ inUse: z.boolean() }));
  await setInUse(creator.workspace.id, uuid(params.id), inUse);
});

export const DELETE = creatorRoute<Params>(({ creator, params }) =>
  disconnectAccount(creator.workspace, uuid(params.id)),
);
