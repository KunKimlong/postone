import { creatorRoute, readJson } from "@/core/http";
import { UserError } from "@/core/user-error";
import { createPost } from "@/core/posts/create";
import { listPosts } from "@/core/posts/list";
import { newPostSchema } from "@/core/posts/schema";

// Never log the request: it holds the caption.

export const GET = creatorRoute(({ request, creator }) => {
  const params = new URL(request.url).searchParams;
  const text = params.get("before");
  const before = text ? new Date(text) : null;
  if (before && Number.isNaN(before.getTime())) throw new UserError(400, "invalid");
  return listPosts(creator.workspace.id, before, (params.get("q") ?? "").trim().slice(0, 100));
});

export const POST = creatorRoute(
  async ({ request, creator }) => createPost(creator, await readJson(request, newPostSchema)),
  "newPost",
);
