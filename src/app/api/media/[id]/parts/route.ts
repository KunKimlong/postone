import { creatorRoute, readJson, uuid } from "@/core/http";
import { partLinks, partsSchema, uploadedParts } from "@/core/media/media";

type Params = { id: string };

export const GET = creatorRoute<Params>(({ creator, params }) => uploadedParts(creator.workspace.id, uuid(params.id)));

export const POST = creatorRoute<Params>(async ({ request, creator, params }) => {
  const { numbers } = await readJson(request, partsSchema);
  return partLinks(creator.workspace.id, uuid(params.id), numbers);
});
