import { NextRequest } from "next/server";
import { handleRoute } from "@/lib/http/route-handler";
import { paginatedResponse } from "@/lib/http/api-response";
import { parsePagination } from "@/lib/pagination";

export async function GET(request: NextRequest) {
  return handleRoute(async () => {
    const pagination = parsePagination(request.nextUrl.searchParams);
    // Landing page tidak menampilkan kegiatan untuk dokumentasi dan transparasi publik
    return paginatedResponse([], { ...pagination, total: 0, totalPages: 0 });
  });
}
