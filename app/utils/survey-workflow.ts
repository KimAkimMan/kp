import type { FieldSurvey } from "@/app/types";

// Status alur survei dari backend (enum SurveyStatus). Label UI "Data Lengkap" menggabungkan
// SELESAI_SURVEY, DIVERIFIKASI, dan DIKONVERSI, jadi keputusan tombol selalu memakai status mentah.
export function getSurveyWorkflow(survey: Pick<FieldSurvey, "workflowStatus" | "programId">) {
  const status = survey.workflowStatus ?? "";
  const isConverted = !!survey.programId || status === "DIKONVERSI";
  const isVerified = isConverted || status === "DIVERIFIKASI";
  const canVerify = !isVerified && (status === "SELESAI_SURVEY" || status === "MENUNGGU_VERIFIKASI");
  return { isConverted, isVerified, canVerify };
}
