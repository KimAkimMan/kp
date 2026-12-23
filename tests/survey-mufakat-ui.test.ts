import React, { type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AdminSurveyConversionModal } from "@/app/components/views/admin-survey/AdminSurveyConversionModal";
import { AdminSurveyDetailSection } from "@/app/components/views/admin-survey/AdminSurveyDetailSection";
import { getSurveyWorkflow } from "@/app/utils/survey-workflow";
import { mapApiSurveyToSurvey } from "@/app/utils/api-mappers";
import { useAdminSurveyForm, type UseAdminSurveyFormReturn } from "@/app/components/views/admin-survey/useAdminSurveyForm";

type ElementProps = { children?: ReactNode; onSubmit?: (e: React.FormEvent) => void; value?: unknown; readOnly?: boolean; disabled?: boolean; type?: string; label?: string };
function elements(node: ReactNode): ReactElement<ElementProps>[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!React.isValidElement<ElementProps>(node)) return [];
  return [node, ...elements(node.props.children)];
}
const survey = mapApiSurveyToSurvey({ id: "s1", status: "DIVERIFIKASI", kategori: "Drainase/TPT",
  kecamatan: "Kecamatan sumber", desaKelurahan: "Desa sumber", detailLokasi: "Blok sumber", panjang: 4, lebar: 3, tinggi: 2, satuan: "m3", luasVolume: 24 });
function modalProps(operatorId: string) {
  return {
    convertingSurvey: survey, operators: [{ id: 7, nama: "Operator", role: "Operator" as const, email: "op@example.test" }],
    convertedNama: "Kegiatan baru", setConvertedNama: vi.fn(), convertedKategori: "Stale", setConvertedKategori: vi.fn(),
    convertedPagu: "1000", setConvertedPagu: vi.fn(), convertedTarget: 24, setConvertedTarget: vi.fn(),
    convertedSatuan: "m3", setConvertedSatuan: vi.fn(), convertedKecamatan: "Stale", setConvertedKecamatan: vi.fn(),
    convertedDesa: "Stale", setConvertedDesa: vi.fn(), convertedDetailLokasi: "Stale", setConvertedDetailLokasi: vi.fn(),
    convertedOperatorId: operatorId, setConvertedOperatorId: vi.fn(), onClose: vi.fn(), onConfirm: vi.fn(),
  };
}
function submit(node: ReactNode) {
  const form = elements(node).find((element) => element.type === "form");
  expect(form).toBeDefined();
  form!.props.onSubmit!({ preventDefault: vi.fn() } as unknown as React.FormEvent);
}
function detail(status: string, programId?: number, measurements: Partial<typeof survey> = {}) {
  const data = mapApiSurveyToSurvey({ ...survey, ...measurements, status, programId });
  return renderToStaticMarkup(React.createElement(AdminSurveyDetailSection, {
    detailSurvey: data, connectedProgram: undefined, ...getSurveyWorkflow(data),
    onClose: vi.fn(), onVerifySurvey: vi.fn(), onRejectSurvey: vi.fn(), onRequestRevision: vi.fn(), onOpenConversionModal: vi.fn(),
  }));
}
describe("K03/K04 conversion UI", () => {
  it("renders immutable category/location and explicit unassigned option without Admin period input", () => {
    const props = modalProps("unassigned");
    const tree = AdminSurveyConversionModal(props);
    for (const value of [survey.kategori, survey.kecamatan, survey.desaKelurahan, survey.detailLokasi]) {
      expect(elements(tree).some((element) => element.props.value === value && element.props.readOnly)).toBe(true);
    }
    expect(elements(tree).some((element) => element.type === "option" && element.props.value === "unassigned")).toBe(true);
    expect(elements(tree).some((element) => element.props.label === "Target Volume & Satuan" && element.props.readOnly)).toBe(true);
    expect(elements(tree).some((element) => element.props.value === "m3" && element.props.disabled)).toBe(true);
    submit(tree);
    expect(props.onConfirm).toHaveBeenCalledWith(expect.objectContaining({ kategori: survey.kategori,
      kecamatan: survey.kecamatan, desaKelurahan: survey.desaKelurahan, detailLokasi: survey.detailLokasi,
      operatorPengelolaId: null, operatorPengelola: null }));
    expect(props.onConfirm.mock.calls[0][0]).not.toHaveProperty("periode");
  });
  it.each(["", "999", "bad"])("does not turn an absent/stale operator choice (%s) into an assignment", (id) => {
    const props = modalProps(id); submit(AdminSurveyConversionModal(props)); expect(props.onConfirm).not.toHaveBeenCalled();
  });
  it("submits exactly the explicitly chosen operator", () => {
    const props = modalProps("7"); submit(AdminSurveyConversionModal(props));
    expect(props.onConfirm).toHaveBeenCalledWith(expect.objectContaining({ operatorPengelolaId: 7, operatorPengelola: "Operator" }));
  });
  it.each(["DRAFT", "PERLU_REVISI", "DIKONVERSI"])("does not render a conversion form for %s", (status) => {
    expect(AdminSurveyConversionModal({ ...modalProps("7"), convertingSurvey: { ...survey, workflowStatus: status } })).toBeNull();
  });
});
describe("K06/K07 detail and statistics", () => {
  it("offers a correction instead of conversion or approval for incomplete dimensions", () => {
    const verified = detail("DIVERIFIKASI", undefined, { lebar: undefined });
    expect(verified).toContain("Minta Perbaikan Ukuran");
    expect(verified).not.toContain("Buat Kegiatan Baru");
    expect(detail("SELESAI_SURVEY", undefined, { lebar: undefined })).not.toContain("Setujui &amp; Verifikasi");
  });
  it.each(["SELESAI_SURVEY", "MENUNGGU_VERIFIKASI"])("renders all three Admin decisions for %s", (status) => {
    const html = detail(status);
    for (const action of ["Setujui &amp; Verifikasi", "Minta Revisi", "Tolak Survey"]) expect(html).toContain(action);
    expect(html).not.toContain("Buat Kegiatan Baru");
  });
  it.each(["DRAFT", "PERLU_REVISI", "DIVERIFIKASI", "DIKONVERSI"])("does not render review actions for %s", (status) => {
    const html = detail(status);
    for (const action of ["Setujui &amp; Verifikasi", "Minta Revisi", "Tolak Survey"]) expect(html).not.toContain(action);
  });
  it("preserves converted representation after the activity is soft-deleted", () => {
    const html = detail("DIKONVERSI", 8);
    expect(html).toContain("Riwayat konversi tetap tersimpan"); expect(html).not.toContain("Buat Kegiatan Baru");
  });
  it("does not offer conversion for ambiguous legacy programId", () => {
    const html = detail("DIVERIFIKASI", 8);
    expect(html).toContain("Relasi kegiatan lama dipertahankan"); expect(html).not.toContain("Buat Kegiatan Baru");
  });
  it("keeps counts/filter agreement independent of an active program list", () => {
    let result: UseAdminSurveyFormReturn | undefined;
    function Probe() {
      result = useAdminSurveyForm({ currentUser: { id: 1, nama: "Admin", role: "Admin", email: "admin@example.test" }, operators: [], programs: [],
        surveys: [{ ...survey, workflowStatus: "DIKONVERSI", programId: 8 }, { ...survey, id: "legacy", workflowStatus: "DRAFT", programId: 9 }] });
      if (result.filterStatusKonversi !== "converted") result.setFilterStatusKonversi("converted");
      return null;
    }
    renderToStaticMarkup(React.createElement(Probe));
    expect(result!.convertedCount).toBe(1); expect(result!.unconvertedCount).toBe(1);
    expect(result!.filteredSurveys.map((row) => row.id)).toEqual(["s1"]);
  });
});
