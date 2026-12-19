import { accountsConfigured } from "@/core/accounts/accounts";
import { badRequest, noKey, partnerError, refuseOtherSites } from "@/core/http";
import { InvalidPostError, postSchema, publishNow } from "@/core/posts/publish";

// Never log the request: it holds the caption and the files.

export async function POST(request: Request) {
  const refused = refuseOtherSites(request);
  if (refused) return refused;
  if (!accountsConfigured()) return noKey();

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return badRequest("The upload could not be read.");
  }

  let raw: unknown;
  try {
    raw = JSON.parse(String(form.get("post") ?? ""));
  } catch {
    return badRequest("The post could not be read.");
  }
  const parsed = postSchema.safeParse(raw);
  if (!parsed.success) return badRequest(parsed.error.issues[0]?.message ?? "Check the post.");

  const files = form.getAll("files").filter((f): f is File => f instanceof File);
  try {
    return Response.json({ outcomes: await publishNow(parsed.data, files) });
  } catch (e) {
    if (e instanceof InvalidPostError) return badRequest(e.message);
    return partnerError(e);
  }
}
