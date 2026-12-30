import { inviteCreator } from "@/core/admin/actions";
import { adminRoute } from "@/core/admin/guard";

export const POST = adminRoute(async (request, admin) =>
  inviteCreator(admin.userId, await request.json().catch(() => null)),
);
