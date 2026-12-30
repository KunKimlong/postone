import { creatorRoute } from "@/core/http";
import { summary } from "@/core/posts/list";

export const GET = creatorRoute(({ creator }) => summary(creator.workspace.id));
