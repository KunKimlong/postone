import { recordPayment } from "@/core/admin/actions";
import { adminRoute } from "@/core/admin/guard";

export const POST = adminRoute<{ id: string }>(async (request, admin, { id }) =>
  recordPayment(admin.userId, id, await request.json().catch(() => null)),
);
