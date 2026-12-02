import { NextRequest } from "next/server";
import { handleRoute } from "@/lib/http/route-handler";
import { programPublicService } from "@/modules/programs/program-public.service";

type Context = { params: Promise<{ ref: string }> };

/**
 * Melayani foto publik dari object storage (R2) dengan redirect ke URL presigned.
 * URL di halaman tetap stabil, sedangkan presign dibuat ulang saat cache habis.
 */
export async function GET(_request: NextRequest, context: Context) {
  return handleRoute(async () => {
    const { ref } = await context.params;
    const url = await programPublicService.resolvePhotoUrl(ref);
    return new Response(null, {
      status: 302,
      headers: { Location: url, "Cache-Control": "public, max-age=300" },
    });
  });
}
