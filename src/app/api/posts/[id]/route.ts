import { creatorRoute, uuid } from "@/core/http";
import { getPost } from "@/core/posts/list";

export const GET = creatorRoute<{ id: string }>(async ({ creator, params }) => ({
  post: await getPost(creator.workspace.id, uuid(params.id)),
}));
