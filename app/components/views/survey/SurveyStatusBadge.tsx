import type { FieldSurvey } from "@/app/types";
import { getSurveyWorkflow } from "@/app/utils/survey-workflow";

export function SurveyStatusBadge({ survey }: { survey: FieldSurvey }) {
  const { canVerify, isVerified, isConverted } = getSurveyWorkflow(survey);
  if (canVerify) return <span className="badge sedang">Menunggu Verifikasi</span>;
  if (isVerified) return <span className="badge selesai">{isConverted ? "Dikonversi" : "Diverifikasi"}</span>;
  if (survey.workflowStatus === "PERLU_REVISI") {
    return <span className="badge bg-[#FEF7E9] text-[#9C5311]">Perlu Revisi</span>;
  }
  return <span className="badge belum">{survey.workflowStatus === "DRAFT" ? "Draf" : survey.status}</span>;
}
