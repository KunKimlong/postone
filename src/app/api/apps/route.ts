import { listApps } from "@/core/apps/apps";
import { creatorRoute } from "@/core/http";

export const GET = creatorRoute(({ creator }) => listApps(creator.userId));
