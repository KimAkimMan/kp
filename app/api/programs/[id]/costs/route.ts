import { NextRequest } from "next/server";
import { handleRoute } from "@/lib/http/route-handler";
import { parsePositiveId, parseRequestBody } from "@/lib/http/request";
import { successResponse } from "@/lib/http/api-response";
import { requireRole, requireUser } from "@/modules/auth/auth.context";
import { parseCostInput } from "@/modules/programs/program.action.schema";
import { programActions } from "@/modules/programs/program.actions";
import { programService } from "@/modules/programs/program.service";
import { programCostService } from "@/modules/programs/program-cost.service";
import { operationRateLimiter } from "@/modules/auth/rate-limit";
import { parseJsonObject } from "@/lib/validation";
import { completeDirectUpload, parseCompletedUploadInput, parseDirectUploadInput, presignDirectUpload } from "@/modules/storage/direct-upload.service";
import { ApiError } from "@/lib/http/api-error";
import type { AuthenticatedUser } from "@/modules/auth/auth.types";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, context: Context) {
  return handleRoute(async () => {
    const user = await requireUser();
    const programId = parsePositiveId((await context.params).id);
    const result = await programCostService.list(programId, user as AuthenticatedUser);
    return successResponse(result);
  });
}

export async function POST(request: NextRequest, context: Context) {
  const { id } = await context.params;
  return handleRoute(
    async () => {
      const user = await requireRole("ADMIN", "OPERATOR");
      const rateLimit = await operationRateLimiter.check(request, user.id);
      if (!rateLimit.allowed) {
        throw new ApiError("RATE_LIMITED", "Terlalu banyak request. Coba lagi nanti.", 429);
      }
      const programId = parsePositiveId(id);
      await programService.assertCanEdit(programId, user);
      const body = parseJsonObject(await parseRequestBody(request));
      const prefix = "programs/" + programId + "/receipts/" + user.id;
      if (body.action === "presign") {
        return successResponse(await presignDirectUpload(prefix, parseDirectUploadInput(body), "document"));
      }
      const input = parseCostInput(body);
      const document = body.document == null ? undefined
        : await completeDirectUpload(prefix, parseCompletedUploadInput(body.document), "document");
      return successResponse(await programActions.addCost(programId, input, user.id, user.nama, document), 201);
    },
    undefined,
    { idempotencyScope: { method: "POST", path: "/api/programs/" + id + "/costs" } },
  );
}
