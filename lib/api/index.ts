export { ApiClient, ApiClientError, apiClient } from "./client";
export type { ApiResponse, PaginatedResponse } from "./client";
export type {
  PublicProgram,
  PublicProgramSummary,
  PublicAchievement,
  DocumentationPhoto,
} from "./types";
export { authApi } from "@/modules/auth/auth.client";
export { adviceApi } from "@/modules/advice/advice.client";
export { programApi } from "@/modules/programs/program.client";
export { surveyApi } from "@/modules/surveys/survey.client";
export { userApi } from "@/modules/users/user.client";
export { reportApi } from "@/modules/reports/report.client";
export type { ReportSummary } from "@/modules/reports/report.client";
export { systemApi } from "@/modules/system/system.client";
export { referenceDataApi } from "@/modules/reference-data/reference-data.client";
