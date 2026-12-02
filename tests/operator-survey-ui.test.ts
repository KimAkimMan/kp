import React, { type ReactElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FieldSurvey, User } from "@/app/types";

// Deterministic hook rerenders exercise the real handlers without a DOM/DB.
const state = vi.hoisted(() => ({ index: 0, values: new Map<number, unknown>(), effects: [] as Array<() => void> }));
const api = vi.hoisted(() => ({ reviews: vi.fn() }));
vi.mock("@/lib/api", async (original) => ({ ...await original<typeof import("@/lib/api")>(), surveyApi: api }));
vi.mock("react", async (original) => ({
  ...await original<typeof import("react")>(),
  useState: (initial: unknown) => {
    const index = state.index++;
    if (!state.values.has(index)) state.values.set(index, typeof initial === "function" ? initial() : initial);
    return [state.values.get(index), (value: unknown) => state.values.set(index, typeof value === "function" ? value(state.values.get(index)) : value)];
  },
  useCallback: (fn: unknown) => fn,
  useRef: (value: unknown) => ({ current: value }),
  useEffect: (fn: () => void) => state.effects.push(fn),
}));
import { SurveyView } from "@/app/components/views/SurveyView";
import { SurveyListSection } from "@/app/components/views/survey/SurveyListSection";
import { SurveyFormSection } from "@/app/components/views/survey/SurveyFormSection";
import { ConfirmDialog } from "@/app/components/ui/ConfirmDialog";
import { SurveyReviewNotes } from "@/app/components/views/survey/SurveyReviewNotes";

const operator: User = { id: 7, nama: "Operator", email: "op@example.test", role: "Operator" };
const survey: FieldSurvey = { id: "s-1", kodeSurvey: "S-001", tanggal: "2028-04-03", surveyor: "Operator", surveyorId: 7, namaKegiatan: "Perbaikan drainase", kategori: "Drainase/TPT", kecamatan: "Kecamatan", desaKelurahan: "Desa", detailLokasi: "Blok A", kondisi: "Baik", tingkatUrgensi: "Rendah", uraianTemuan: "Perbaiki saluran", rekomendasi: "Perbaikan", status: "Data Belum Lengkap", workflowStatus: "PERLU_REVISI", createdAt: "2028-04-03", foto: true, satuan: "m3", panjang: 4, lebar: 3, tinggi: 2, luasVolume: 24 };
type Props = Record<string, unknown> & { children?: ReactNode; onClick?: () => void };
function elements(node: ReactNode | Promise<ReactNode>): ReactElement<Props>[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!React.isValidElement<Props>(node)) return [];
  return [node, ...elements(node.props.children)];
}
function text(node: ReactNode): string {
  if (Array.isArray(node)) return node.map(text).join(" ");
  if (React.isValidElement<Props>(node)) return text(node.props.children);
  return typeof node === "string" ? node : "";
}
beforeEach(() => { state.index = 0; state.values.clear(); state.effects = []; vi.clearAllMocks(); });
function view(save = vi.fn().mockResolvedValue(undefined)) {
  state.index = 0;
  return SurveyView({ currentUser: operator, programs: [], surveys: [survey], onSaveSurvey: save, onDeleteSurvey: vi.fn() });
}
describe("operator survey edit/resubmit", () => {
  it("resubmits the selected revised row and retains all input/photo when save rejects", async () => {
    const save = vi.fn().mockRejectedValue(new Error("Server menolak penyimpanan"));
    let tree = view(save);
    let section = elements(tree).find((e) => e.type === SurveyFormSection)!;
    let shared = section.props.form as ReturnType<typeof import("@/app/components/views/survey/useSurveyForm").useSurveyForm>;
    shared.handleEditSurvey(survey);
    tree = view(save);
    section = elements(tree).find((e) => e.type === SurveyFormSection)!;
    shared = section.props.form as typeof shared;
    shared.setStatus("Data Lengkap");
    tree = view(save);
    section = elements(tree).find((e) => e.type === SurveyFormSection)!;
    const offset = state.index;
    const props = section.props as unknown as React.ComponentProps<typeof SurveyFormSection>;
    const formTree = SurveyFormSection(props);
    (elements(formTree).find((e) => e.type === "form")!.props.onSubmit as (e: unknown) => void)({ preventDefault: vi.fn() });
    state.index = offset;
    const confirmingTree = SurveyFormSection(props);
    const dialog = elements(confirmingTree).find((e) => e.type === ConfirmDialog)!;
    await (dialog.props.onConfirm as () => Promise<void>)();
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ id: "s-1", kodeSurvey: "S-001", status: "Data Lengkap", tanggal: "2028-04-03", tinggi: 2, foto: true }), undefined);
    tree = view(save);
    const retained = elements(tree).find((e) => e.type === SurveyFormSection)!.props.form as typeof shared;
    expect(retained.editingId).toBe("s-1");
    expect(retained.namaKegiatan).toBe(survey.namaKegiatan);
    expect(retained.errorMessage).toBe("Server menolak penyimpanan");
  });
  it("loads and displays Admin revision/rejection reasons for the selected survey", async () => {
    api.reviews.mockResolvedValue({ data: { reviews: [{ id: "r1", decision: "PERLU_REVISI", notes: "Lengkapi ukuran saluran", reviewedAt: "2028-04-04", reviewer: { nama: "Admin" } }, { id: "r2", decision: "DITOLAK", notes: "Lokasi belum sesuai", reviewedAt: "2028-04-02" }], history: [] } });
    SurveyReviewNotes({ surveyId: "s-1" });
    state.effects[0]();
    await vi.waitFor(() => expect(api.reviews).toHaveBeenCalledWith("s-1"));
    state.index = 0;
    const tree = SurveyReviewNotes({ surveyId: "s-1" });
    expect(text(tree)).toContain("Lengkapi ukuran saluran");
    expect(text(tree)).toContain("Lokasi belum sesuai");
    expect(text(tree)).toContain("Perlu Revisi");
    expect(text(tree)).toContain("Ditolak");
  });
  it("opens the selected survey in the displayed shared form, retaining original identity and dimensions", () => {
    let tree = view();
    elements(tree).find((e) => text(e).includes("Daftar Survey Lapangan") && e.type === "button")!.props.onClick!();
    tree = view();
    const list = elements(tree).find((e) => e.type === SurveyListSection)!;
    (list.props.onEditSurvey as (s: FieldSurvey) => void)(survey);
    tree = view();
    const form = elements(tree).find((e) => e.type === SurveyFormSection);
    expect(form, "edit must switch the visible tab").toBeDefined();
    const shared = form!.props.form as { editingId: string; namaKegiatan: string; volume: unknown; buildSurvey: () => FieldSurvey };
    expect(shared.editingId).toBe("s-1");
    expect(shared.namaKegiatan).toBe(survey.namaKegiatan);
    expect(shared.volume).toMatchObject({ panjang: "4", lebar: "3", tinggi: "2" });
    expect(shared.buildSurvey()).toMatchObject({ id: "s-1", kodeSurvey: "S-001", foto: true });
  });
  it("sembunyikan tombol edit untuk survey yang sudah diverifikasi atau dikonversi", () => {
    const locked = { ...survey, workflowStatus: "DIVERIFIKASI" };
    const tree = SurveyListSection({
      surveys: [locked],
      searchTerm: "",
      setSearchTerm: vi.fn(),
      filterKecamatan: "",
      setFilterKecamatan: vi.fn(),
      filterKondisi: "",
      setFilterKondisi: vi.fn(),
      onViewSurvey: vi.fn(),
      onEditSurvey: vi.fn(),
      onDeleteSurvey: vi.fn(),
      isAdmin: false,
      onAddSurvey: vi.fn(),
    });
    expect(elements(tree).some((element) => element.props.title === "Edit Data Survey")).toBe(false);
    expect(elements(tree).some((element) => element.props.title === "Lihat Detail Survey")).toBe(true);
  });
});
