import { NextRequest } from "next/server";
import { handleRoute } from "@/lib/http/route-handler";
import { successResponse } from "@/lib/http/api-response";
import { programPublicService } from "@/modules/programs/program-public.service";

export async function GET(request: NextRequest) {
  return handleRoute(async () => {
    const params = request.nextUrl.searchParams;
    const summary = await programPublicService.summary({
      tahun: params.get("tahun") ?? undefined,
      kategori: params.get("kategori") ?? undefined,
    });
    return successResponse(summary);
  });
}
