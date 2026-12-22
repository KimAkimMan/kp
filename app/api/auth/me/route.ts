import { handleRoute } from "@/lib/http/route-handler";
import { successResponse } from "@/lib/http/api-response";
import { requireUser } from "@/modules/auth/auth.context";

export const instant = false;

export async function GET() {
  const response = await handleRoute(async () => successResponse(await requireUser()));
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
