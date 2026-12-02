import { NextRequest } from "next/server";
import { surveyService } from "@/modules/surveys/survey.service";
import { handleRoute } from "@/lib/http/route-handler";
import { successResponse } from "@/lib/http/api-response";
import { requireUser } from "@/modules/auth/auth.context";
import { surveyStatusHistoryRepository } from "@/modules/surveys/survey-review.repository";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, context: Context) {
  return handleRoute(async () => {
    const user = await requireUser();
    const { id } = await context.params;
    await surveyService.get(id, user);
    const history = await surveyStatusHistoryRepository.list(id);
    return successResponse(history);
  });
}