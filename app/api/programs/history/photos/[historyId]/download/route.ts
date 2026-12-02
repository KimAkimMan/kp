import { NextRequest } from "next/server";
import { handleRoute } from "@/lib/http/route-handler";
import { parsePositiveId } from "@/lib/http/request";
import { successResponse } from "@/lib/http/api-response";
import { requireRole } from "@/modules/auth/auth.context";
import { programHistoryService } from "@/modules/programs/program-history.service";

type Context = { params: Promise<{ historyId: string }> };

export async function GET(_request: NextRequest, context: Context) {
  return handleRoute(async () => {
    const user = await requireRole("ADMIN", "OPERATOR", "PIMPINAN");
    const historyId = parsePositiveId((await context.params).historyId, "historyId");
    return successResponse(await programHistoryService.downloadPhoto(historyId, user));
  });
}
