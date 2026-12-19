import { connection } from "next/server";
import { checkHealth } from "@/core/health";

/** For the outside monitor (Architecture, section 11). Says only whether each part answers. */
export async function GET() {
  await connection();
  const health = await checkHealth();
  return Response.json(health, { status: health.ok ? 200 : 503 });
}
