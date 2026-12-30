import { hasAccess } from "@/core/access/access";
import { creatorRoute, readJson } from "@/core/http";
import { UserError } from "@/core/user-error";
import { startUpload, startUploadSchema } from "@/core/media/media";

export const POST = creatorRoute(async ({ request, creator }) => {
  if (!hasAccess(creator.workspace)) throw new UserError(403, "noAccess");
  return startUpload(creator.workspace.id, await readJson(request, startUploadSchema));
}, "newUpload");
