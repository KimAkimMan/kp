import { handleRoute } from "@/lib/http/route-handler";
import { successResponse } from "@/lib/http/api-response";
import { programPublicService } from "@/modules/programs/program-public.service";

export async function GET() {
  return handleRoute(async () => {
    return successResponse(await programPublicService.photos());
  });
}
