import { cancelInvitation } from "@/core/admin/actions";
import { adminRoute } from "@/core/admin/guard";

export const DELETE = adminRoute<{ id: string }>((_request, admin, { id }) => cancelInvitation(admin.userId, id));
