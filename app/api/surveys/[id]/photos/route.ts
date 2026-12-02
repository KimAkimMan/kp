import { NextRequest } from "next/server";
import { handleRoute } from "@/lib/http/route-handler";
import { successResponse } from "@/lib/http/api-response";
import { requireRole, requireUser } from "@/modules/auth/auth.context";
import { surveyPhotoService } from "@/modules/surveys/survey-photo.service";
import type { AuthenticatedUser } from "@/modules/auth/auth.types";
import { ApiError } from "@/lib/http/api-error";
import { operationRateLimiter } from "@/modules/auth/rate-limit";
import { readBoundedFormData } from "@/lib/http/body-limit";
import { MAX_FILE_SIZE } from "@/lib/storage";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, context: Context) {
  return handleRoute(async () => {
    const user = await requireUser();
    const surveyId = (await context.params).id;
    const result = await surveyPhotoService.list(surveyId, user as AuthenticatedUser);
    return successResponse(result);
  });
}
export async function POST(request: NextRequest, context: Context) {
  return handleRoute(
    async () => {
      const user = await requireRole("ADMIN", "OPERATOR");
      const rateLimit = await operationRateLimiter.check(request, user.id);
      if (!rateLimit.allowed) {
        throw new ApiError("RATE_LIMITED", "Terlalu banyak request. Coba lagi nanti.", 429);
      }
      const surveyId = (await context.params).id;
      await surveyPhotoService.assertCanManage(surveyId, user as AuthenticatedUser);
      // One file (10 MiB) plus bounded multipart headers/text overhead. Count
      // actual streamed bytes before formData, not just Content-Length.
      const formData = await readBoundedFormData(request, MAX_FILE_SIZE + 64 * 1024);
      const file = formData.get("file");
      const caption = formData.get("caption") as string | null;
      const latitude = formData.get("latitude") ? Number(formData.get("latitude")) : undefined;
      const longitude = formData.get("longitude") ? Number(formData.get("longitude")) : undefined;

      if (!file || typeof file === "string") {
        throw new ApiError("VALIDATION_ERROR", "File tidak ditemukan.", 400);
      }

      const result = await surveyPhotoService.addPhoto(
        surveyId,
        { file, caption: caption ?? undefined, latitude, longitude },
        user as AuthenticatedUser,
      );
      return successResponse(result, 201);
    },
    undefined,
    { idempotencyScope: { method: "POST", path: "/api/surveys/[id]/photos" } },
  );
}
