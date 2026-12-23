// Shared by the API and UI. Completeness labels are not workflow decisions.
export function canReviewSurvey(status: string | undefined): boolean {
  return status === "SELESAI_SURVEY" || status === "MENUNGGU_VERIFIKASI";
}

export function isConvertedSurvey(status: string | undefined): boolean {
  return status === "DIKONVERSI";
}

// MariaDB stores milliseconds. Consecutive edits within one tick still need distinct versions.
export function nextSurveyVersion(previous: Date) {
  return new Date(Math.max(Date.now(), previous.getTime() + 1));
}
