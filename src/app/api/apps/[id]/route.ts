import { removeApp } from "@/core/apps/apps";
import { creatorRoute } from "@/core/http";

export const DELETE = creatorRoute<{ id: string }>(({ creator, params }) => removeApp(creator.userId, params.id));
