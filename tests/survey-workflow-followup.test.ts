import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mapApiSurveyToSurvey } from "@/app/utils/api-mappers";
import { getSurveyWorkflow } from "@/app/utils/survey-workflow";
import { AdminSurveyDetailSection } from "@/app/components/views/admin-survey/AdminSurveyDetailSection";
import { AdminSurveyListSection } from "@/app/components/views/admin-survey/AdminSurveyListSection";
import { DashboardSurveyBanner } from "@/app/components/views/dashboard/DashboardSurveyBanner";
import { DashboardOperatorSurveySection } from "@/app/components/views/dashboard/DashboardOperatorSurveySection";
import { SurveyStatusBadge } from "@/app/components/views/survey/SurveyStatusBadge";
import { useAdminSurveyForm, type UseAdminSurveyFormReturn } from "@/app/components/views/admin-survey/useAdminSurveyForm";
import type { FieldSurvey, Program } from "@/app/types";

const db = vi.hoisted(() => ({
  lock: vi.fn(),
  findFirst: vi.fn(),
  updateMany: vi.fn(),
  findUnique: vi.fn(),
  createReview: vi.fn(),
  createHistory: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    $transaction: async (run: (tx: unknown) => unknown) => run({
      $queryRawUnsafe: db.lock,
      fieldSurvey: { findFirst: db.findFirst, updateMany: db.updateMany, findUnique: db.findUnique },
      surveyReview: { create: db.createReview },
      surveyStatusHistory: { create: db.createHistory },
    }),
  },
}));
import { surveyReviewRepository } from "@/modules/surveys/survey-review.repository";

function renderForm(
  surveys: FieldSurvey[],
  programs: Program[] = [],
  filter: UseAdminSurveyFormReturn["filterStatusKonversi"] = "all",
  search = "",
) {
  let result: UseAdminSurveyFormReturn | undefined;
  function Probe() {
    result = useAdminSurveyForm({
      currentUser: { id: 1, nama: "Admin", email: "admin@example.test", role: "Admin" },
      surveys,
      programs,
      operators: [],
    });
    if (result.filterStatusKonversi !== filter) result.setFilterStatusKonversi(filter);
    if (result.searchTerm !== search) result.setSearchTerm(search);
    return null;
  }
  renderToStaticMarkup(createElement(Probe));
  return result!;
}

const version = new Date("2026-12-23T00:00:00.000Z");
const source = { updatedAt: version, programLinks: [], satuan: "m2", panjang: 20, lebar: 2 };

describe("submitted survey approval", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    db.updateMany.mockResolvedValue({ count: 1 });
  });

  it.each(["SELESAI_SURVEY", "MENUNGGU_VERIFIKASI"])("approves %s and records its actual prior status", async (status) => {
    db.findFirst.mockResolvedValue({ ...source, id: "s1", status });
    db.findUnique.mockResolvedValue({ id: "s1", status: "DIVERIFIKASI" });
    await expect(surveyReviewRepository.review("s1", "DISETUJUI", "Diperiksa", 1, version))
      .resolves.toEqual({ id: "s1", foto: false, status: "DIVERIFIKASI" });
    expect(db.updateMany).toHaveBeenCalledWith({
      where: { id: "s1", status, deletedAt: null },
      data: { status: "DIVERIFIKASI", verifiedById: 1, verifiedAt: expect.any(Date), updatedAt: expect.any(Date) },
    });
    expect(db.createHistory).toHaveBeenCalledWith({ data: {
      surveyId: "s1", fromStatus: status, toStatus: "DIVERIFIKASI", changedById: 1, reason: "Diperiksa",
    } });
    expect(db.createReview).toHaveBeenCalledWith({ data: {
      surveyId: "s1", reviewerId: 1, decision: "DISETUJUI", notes: "Diperiksa",
    } });
  });

  it("does not record a review when the conditional transition loses a race", async () => {
    db.findFirst.mockResolvedValue({ ...source, id: "s1", status: "SELESAI_SURVEY" });
    db.updateMany.mockResolvedValue({ count: 0 });
    await expect(surveyReviewRepository.review("s1", "DISETUJUI", null, 1, version))
      .rejects.toMatchObject({ code: "SURVEY_ALREADY_REVIEWED" });
    expect(db.createReview).not.toHaveBeenCalled();
    expect(db.createHistory).not.toHaveBeenCalled();
  });

  it.each(["DITOLAK", "PERLU_REVISI"] as const)("allows Admin to %s a submitted survey with a reason", async (decision) => {
    db.findFirst.mockResolvedValue({ ...source, id: "s1", status: "SELESAI_SURVEY" });
    db.findUnique.mockResolvedValue({ id: "s1", status: decision === "DITOLAK" ? "DRAFT" : "PERLU_REVISI" });
    await expect(surveyReviewRepository.review("s1", decision, "Data lokasi perlu diperjelas", 1, version))
      .resolves.toEqual({ id: "s1", foto: false, status: decision === "DITOLAK" ? "DRAFT" : "PERLU_REVISI" });
    expect(db.updateMany).toHaveBeenCalledWith({
      where: { id: "s1", status: "SELESAI_SURVEY", deletedAt: null },
      data: {
        status: decision === "DITOLAK" ? "DRAFT" : "PERLU_REVISI", updatedAt: expect.any(Date),
        ...(decision === "DITOLAK" ? { verifiedById: null, verifiedAt: null } : {}),
      },
    });
  });

  it.each(["DITOLAK", "PERLU_REVISI"] as const)("requires a reason for %s", async (decision) => {
    db.findFirst.mockResolvedValue({ ...source, id: "s1", status: "SELESAI_SURVEY" });
    await expect(surveyReviewRepository.review("s1", decision, "   ", 1, version))
      .rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    expect(db.updateMany).not.toHaveBeenCalled();
  });

  it.each(["DRAFT", "PERLU_REVISI", "DIVERIFIKASI", "DIKONVERSI"])("does not expand review approval to %s", async (status) => {
    db.findFirst.mockResolvedValue({ ...source, id: "s1", status });
    await expect(surveyReviewRepository.review("s1", "DISETUJUI", null, 1, version)).rejects.toThrow();
    expect(db.updateMany).not.toHaveBeenCalled();
  });
});

describe("survey detail representation", () => {
  it("describes PERLU_REVISI without misrepresenting it as missing data or enabling verification", () => {
    const survey = mapApiSurveyToSurvey({ id: "revision", status: "PERLU_REVISI" });
    const html = renderToStaticMarkup(createElement(AdminSurveyDetailSection, {
      detailSurvey: survey, connectedProgram: undefined, ...getSurveyWorkflow(survey),
      onClose: vi.fn(), onVerifySurvey: vi.fn(), onRejectSurvey: vi.fn(),
      onRequestRevision: vi.fn(), onOpenConversionModal: vi.fn(),
    }));
    expect(html).toContain("Survey Perlu Revisi");
    expect(html).not.toContain("Data Belum Lengkap");
    expect(html).not.toContain("Verifikasi Survey");
  });
});

describe("survey status mapping", () => {
  it("finds a newly completed draft by pasted code and shows its submission time alongside the older survey date", () => {
    const submittedAt = "2026-12-23T04:00:00.000Z";
    const surveys = [
      mapApiSurveyToSurvey({ id: "1", kodeSurvey: "SRV-123", tanggal: "2026-10-01", status: "SELESAI_SURVEY", submittedAt }),
      mapApiSurveyToSurvey({ id: "2", kodeSurvey: "SRV-234", status: "SELESAI_SURVEY" }),
    ];
    const form = renderForm(surveys, [], "review", "  srv-123 ");
    const list = renderToStaticMarkup(createElement(AdminSurveyListSection, { surveys, form }));
    expect(list).toContain("2026-10-01");
    expect(list).toContain(submittedAt);
    expect(list).toContain("Menampilkan 1 dari 2 survey");
    expect(list).toContain("Reset Semua Filter");
    expect(list).not.toContain("SRV-234");
  });

  it.each([
    ["Draft", "DRAFT", "Draf"],
    ["Selesai Survey", "SELESAI_SURVEY", "Menunggu Verifikasi"],
    ["Menunggu Verifikasi", "MENUNGGU_VERIFIKASI", "Menunggu Verifikasi"],
    ["Perlu Revisi", "PERLU_REVISI", "Perlu Revisi"],
    ["Diverifikasi", "DIVERIFIKASI", "Diverifikasi"],
    ["Dikonversi", "DIKONVERSI", "Dikonversi"],
  ])("shows %s consistently for raw and mapped statuses", (legacy, workflowStatus, label) => {
    for (const status of [legacy, workflowStatus]) {
      const survey = mapApiSurveyToSurvey({ id: "s", status });
      expect(survey.workflowStatus).toBe(workflowStatus);
      expect(renderToStaticMarkup(createElement(SurveyStatusBadge, { survey }))).toContain(label);
    }
  });

  it("shows the same actionable submissions on the admin dashboard and in the review filter", () => {
    const surveys = ["DRAFT", "PERLU_REVISI", "DIKONVERSI", "DIVERIFIKASI", "SELESAI_SURVEY", "MENUNGGU_VERIFIKASI"]
      .map(status => mapApiSurveyToSurvey({ id: status, kodeSurvey: status, status, programId: status === "DRAFT" ? 5 : null }));
    const form = renderForm(surveys, [], "review");
    expect(form.reviewableCount).toBe(2);
    expect(form.filteredSurveys.map(row => row.id)).toEqual(["SELESAI_SURVEY", "MENUNGGU_VERIFIKASI"]);
    const list = renderToStaticMarkup(createElement(AdminSurveyListSection, { surveys, form }));
    expect(list).toContain("Menunggu Verifikasi (2)");
    expect(list).toContain("Belum Jadi Kegiatan (5)");
    expect(list).toContain("Sudah Jadi Kegiatan (1)");
    const dashboard = renderToStaticMarkup(createElement(DashboardSurveyBanner, {
      surveys, onNavigateToAdminSurvey: vi.fn(), setConfirmDeleteSurveyId: vi.fn(),
    }));
    for (const html of [list, dashboard]) {
      expect(html).toContain("SELESAI_SURVEY");
      expect(html).toContain("MENUNGGU_VERIFIKASI");
      expect(html).not.toContain("DRAFT");
      expect(html).not.toContain("PERLU_REVISI");
    }
  });

  it("distinguishes drafts, pending submissions and decisions on the operator dashboard", () => {
    const surveys = ["DRAFT", "SELESAI_SURVEY", "DIVERIFIKASI"]
      .map(status => mapApiSurveyToSurvey({ id: status, status }));
    const html = renderToStaticMarkup(createElement(DashboardOperatorSurveySection, {
      surveys, onNavigateToSurvey: vi.fn(),
    }));
    expect(html).toContain("Draf");
    expect(html).toContain("Menunggu Verifikasi");
    expect(html).toContain("Diverifikasi");
  });

  it("shows a pending submission as complete without changing its workflow status", () => {
    const survey = mapApiSurveyToSurvey({ id: "pending", status: "MENUNGGU_VERIFIKASI" });
    expect(survey.status).toBe("Data Lengkap");
    expect(survey.workflowStatus).toBe("MENUNGGU_VERIFIKASI");
    expect(getSurveyWorkflow(survey)).toEqual({ isConverted: false, isVerified: false, canVerify: true });
  });
});

describe("survey conversion representation", () => {
  it("uses the workflow indicator for totals and estimates without an active program", () => {
    const surveys = [
      mapApiSurveyToSurvey({ id: "converted", status: "DIKONVERSI", programId: 8, estimasiBiaya: 100 }),
      mapApiSurveyToSurvey({ id: "linked", status: "DRAFT", programId: 9, estimasiBiaya: 200 }),
      mapApiSurveyToSurvey({ id: "submitted", status: "SELESAI_SURVEY", estimasiBiaya: 300 }),
    ];
    // The linked draft even has an active program; that is not a formal conversion.
    const activePrograms = [{ id: 9 }] as Program[];
    for (const programs of [[], activePrograms]) {
      const form = renderForm(surveys, programs);
      expect(form.totalSurveys).toBe(3);
      expect(form.convertedCount).toBe(1);
      expect(form.unconvertedCount).toBe(2);
      expect(form.totalEstimasiUnconverted).toBe(500);
      expect(form.filteredSurveys.filter((s) => getSurveyWorkflow(s).isConverted).map((s) => s.id))
        .toEqual(["converted"]);
      expect(renderForm(surveys, programs, "converted").filteredSurveys.map((s) => s.id))
        .toEqual(["converted"]);
      expect(renderForm(surveys, programs, "unconverted").filteredSurveys.map((s) => s.id))
        .toEqual(["linked", "submitted"]);
    }
  });
});
