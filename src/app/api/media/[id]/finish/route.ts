import { creatorRoute, uuid } from "@/core/http";
import { finishUpload } from "@/core/media/media";

export const POST = creatorRoute<{ id: string }>(({ creator, params }) =>
  finishUpload(creator.workspace.id, uuid(params.id)),
);
