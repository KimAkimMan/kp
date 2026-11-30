import { describe, expect, it } from "vitest";
import { getSurveyWorkflow } from "../app/utils/survey-workflow";

describe("getSurveyWorkflow", () => {
  it("survei lengkap belum diverifikasi: bisa diverifikasi, belum dikonversi", () => {
    expect(getSurveyWorkflow({ workflowStatus: "SELESAI_SURVEY", programId: null })).toEqual({
      isConverted: false,
      isVerified: false,
      canVerify: true,
    });
  });

  it("survei diverifikasi: siap dikonversi, tidak bisa diverifikasi ulang", () => {
    expect(getSurveyWorkflow({ workflowStatus: "DIVERIFIKASI", programId: null })).toEqual({
      isConverted: false,
      isVerified: true,
      canVerify: false,
    });
  });

  it("survei yang sudah punya programId dianggap sudah dikonversi", () => {
    expect(getSurveyWorkflow({ workflowStatus: "SELESAI_SURVEY", programId: 6 })).toEqual({
      isConverted: true,
      isVerified: true,
      canVerify: false,
    });
  });

  it("survei perlu revisi tidak bisa diverifikasi", () => {
    expect(getSurveyWorkflow({ workflowStatus: "PERLU_REVISI", programId: null }).canVerify).toBe(false);
  });
});
