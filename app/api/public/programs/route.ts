import { NextRequest } from "next/server";
import { handleRoute } from "@/lib/http/route-handler";
import { paginatedResponse } from "@/lib/http/api-response";
import { parsePagination } from "@/lib/pagination";
import { programPublicService } from "@/modules/programs/program-public.service";

export async function GET(request: NextRequest) {
  return handleRoute(async () => {
    const params = request.nextUrl.searchParams;
    const pagination = parsePagination(params);
    const result = await programPublicService.list(
      { tahun: params.get("tahun") ?? undefined, kategori: params.get("kategori") ?? undefined },
      pagination.page,
      pagination.pageSize,
    );
    return paginatedResponse(result.data, { ...pagination, ...result.meta });
  });
}
