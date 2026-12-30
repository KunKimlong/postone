import { creatorRoute, uuid } from "@/core/http";
import { deleteUnused } from "@/core/media/media";

export const DELETE = creatorRoute<{ id: string }>(({ creator, params }) =>
  deleteUnused(creator.workspace.id, uuid(params.id)),
);
