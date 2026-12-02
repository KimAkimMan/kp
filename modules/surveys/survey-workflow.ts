// Shared by the API and UI. Completeness labels are not workflow decisions.
export function canReviewSurvey(status: string | undefined): boolean {
  return status === "SELESAI_SURVEY" || status === "MENUNGGU_VERIFIKASI";
}

export function isConvertedSurvey(status: string | undefined): boolean {
  return status === "DIKONVERSI";
}