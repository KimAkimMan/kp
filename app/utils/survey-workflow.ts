import type { FieldSurvey } from "@/app/types";
import { canReviewSurvey, isConvertedSurvey } from "@/modules/surveys/survey-workflow";

// Status alur survei dari backend (enum SurveyStatus). Label UI "Data Lengkap" menggabungkan
// SELESAI_SURVEY, MENUNGGU_VERIFIKASI, DIVERIFIKASI, dan DIKONVERSI.
// Keputusan tombol selalu memakai status mentah, bukan label kelengkapan.
export function getSurveyWorkflow(survey: Pick<FieldSurvey, "workflowStatus" | "programId">) {
  const status = survey.workflowStatus ?? "";
  // programId dapat berupa asosiasi biasa, bukan bukti aksi konversi formal.
  const isConverted = isConvertedSurvey(status);
  const isVerified = isConverted || status === "DIVERIFIKASI";
  const canVerify = canReviewSurvey(status);
  return { isConverted, isVerified, canVerify };
}
