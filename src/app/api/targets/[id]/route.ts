import { creatorRoute, readJson, uuid } from "@/core/http";
import { changeTarget } from "@/core/posts/actions";
import { targetActionSchema } from "@/core/posts/schema";

export const POST = creatorRoute<{ id: string }>(
  async ({ request, creator, params }) =>
    changeTarget(creator.workspace, uuid(params.id), await readJson(request, targetActionSchema)),
  "changePost",
);
