vi.mock("@/app/components/ui/ConfirmationProvider", () => ({
  useDraft: (_values: unknown[], close: () => void) => close,
  useConfirmation: () => ({ discard: (leave: () => void) => leave(), ask: vi.fn() }),
}));

import React, { type ReactElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FieldSurvey, Program, User } from "@/app/types";
import { defaultKecamatanList } from "@/app/data/initialData";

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
import { SurveyFormSection2 } from "@/app/components/views/survey/sections/SurveyFormSection2";
import { ConfirmDialog } from "@/app/components/ui/ConfirmDialog";
import { SurveyReviewNotes } from "@/app/components/views/survey/SurveyReviewNotes";
import { useSurveyForm } from "@/app/components/views/survey/useSurveyForm";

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
beforeEach(() => { state.index = 0; state.values.clear(); state.effects = []; vi.clearAllMocks(); vi.unstubAllGlobals(); });
function view(save = vi.fn().mockResolvedValue(undefined)) {
  state.index = 0;
  return SurveyView({ currentUser: operator, programs: [], surveys: [survey], onSaveSurvey: save, onDeleteSurvey: vi.fn() });
}
describe("survey code generation", () => {
  it("uses a compact code that stays stable across save retries", () => {
    let tree = view();
    let form = elements(tree).find((element) => element.type === SurveyFormSection)!.props.form as ReturnType<typeof useSurveyForm>;
    form.setStatus("Data Belum Lengkap");
    form.setNamaKegiatan("Perbaikan jalan");
    form.setDesaKelurahan("Cigugur");
    form.setUraianTemuan("Permukaan jalan rusak");

    tree = view();
    form = elements(tree).find((element) => element.type === SurveyFormSection)!.props.form as ReturnType<typeof useSurveyForm>;
    const first = form.buildSurvey()!;
    const retry = form.buildSurvey()!;

    expect(first.kodeSurvey).toMatch(/^SRV-\d{8}-[A-F0-9]{8}$/);
    expect(first.kodeSurvey).not.toBe(first.id);
    expect(retry.id).toBe(first.id);
    expect(retry.kodeSurvey).toBe(first.kodeSurvey);
  });
});
describe("operator survey edit/resubmit", () => {
  function useTestSurveyForm(surveys: FieldSurvey[]) {
    state.index = 0;
    return useSurveyForm({ currentUser: operator, programs: [], surveys });
  }

  it("reopens an incomplete draft and submits its original code with the completed measurements", () => {
    const draft = { ...survey, workflowStatus: "DRAFT", rekomendasi: "", tinggi: undefined, luasVolume: undefined };
    useTestSurveyForm([draft]).handleEditSurvey(draft);
    const form = useTestSurveyForm([draft]);
    expect(form.status).toBe("Data Belum Lengkap");
    const section = SurveyFormSection({ form, activeTab: "form", programs: [], surveys: [draft], onSaveSurvey: vi.fn() });
    expect(text(section)).toContain("Survey belum diajukan");
    expect(text(section)).toContain("Simpan Draf");
    form.setVolume({ ...form.volume, tinggi: "2" });
    form.setStatus("Data Lengkap");
    expect(useTestSurveyForm([draft]).buildSurvey()).toMatchObject({
      id: draft.id, kodeSurvey: draft.kodeSurvey, status: "Data Lengkap", rekomendasi: "", tinggi: 2, luasVolume: 24,
    });
  });
  it("stops editing when a refresh drops the original survey instead of creating a replacement", () => {
    useTestSurveyForm([survey]).handleEditSurvey(survey);
    expect(useTestSurveyForm([]).buildSurvey()).toBeNull();
    expect(useTestSurveyForm([]).errorMessage).toContain("sudah tidak tersedia");
  });

  it.each(["", "-6.90000, 108.50000"])("preserves coordinates %s for denied, timed out and unavailable GPS", value => {
    const getCurrentPosition = vi.fn().mockImplementationOnce((_ok, fail) => fail({ code: 1 }))
      .mockImplementationOnce((_ok, fail) => fail({ code: 3 }));
    vi.stubGlobal("navigator", { geolocation: { getCurrentPosition } });
    const form = useTestSurveyForm([]);
    form.setKoordinat(value);
    form.handleGetLocation();
    const afterDenied = useTestSurveyForm([]);
    expect(afterDenied.koordinat).toBe(value);
    expect(afterDenied.locationError).toContain("Izin lokasi ditolak");
    afterDenied.handleGetLocation();
    expect(useTestSurveyForm([]).koordinat).toBe(value);
    expect(useTestSurveyForm([]).locationError).toContain("Waktu pencarian lokasi habis");
    vi.stubGlobal("navigator", {});
    afterDenied.handleGetLocation();
    expect(useTestSurveyForm([]).koordinat).toBe(value);
    expect(useTestSurveyForm([]).locationError).toContain("tidak mendukung GPS");
  });

  it("ignores a stale GPS callback after a newer request", () => {
    const callbacks: Array<(position: { coords: { latitude: number; longitude: number } }) => void> = [];
    vi.stubGlobal("navigator", { geolocation: { getCurrentPosition: vi.fn((ok) => { callbacks.push(ok); }) } });
    const form = useTestSurveyForm([]);
    form.handleGetLocation();
    form.handleGetLocation();
    callbacks[0]?.({ coords: { latitude: 1.23456, longitude: 2.34567 } });
    expect(useTestSurveyForm([]).koordinat).toBe("");
  });

  it("clears a selected photo when the form is discarded or another survey is opened", () => {
    const form = useTestSurveyForm([survey]);
    form.setPhotoFile(new File(["photo"], "a.jpg", { type: "image/jpeg" }));
    form.resetForm();
    expect(useTestSurveyForm([survey]).photoFile).toBeNull();
    const edit = useTestSurveyForm([survey]);
    edit.setPhotoFile(new File(["photo"], "b.jpg", { type: "image/jpeg" }));
    edit.handleEditSurvey(survey);
    expect(useTestSurveyForm([survey]).photoFile).toBeNull();
  });

  it("shares the reference kecamatan list, including Karangkancana", () => {
    const tree = SurveyFormSection2({ kecamatan: "Nama Lama", setKecamatan: vi.fn(), desaKelurahan: "", setDesaKelurahan: vi.fn(), detailLokasi: "", setDetailLokasi: vi.fn(), koordinat: "", setKoordinat: vi.fn(), isGettingLocation: false, handleGetLocation: vi.fn() });
    const options = elements(tree).filter(item => item.type === "option").map(item => item.props.value);
    expect(options).toEqual(["Nama Lama", ...defaultKecamatanList]);
    expect(options).toContain("Karangkancana");
  });
  it("shows only the current operator's own activities in the link selector", () => {
    const programs = [7, null, 9].map((operatorPengelolaId, id) => ({ id, operatorPengelolaId } as Program));
    const tree = SurveyView({ currentUser: operator, programs, surveys: [], onSaveSurvey: vi.fn(), onDeleteSurvey: vi.fn() });
    expect(elements(tree).find(e => e.type === SurveyFormSection)!.props.programs).toEqual([programs[0]]);
  });
  it("discards stale height when switching to m2 and keeps incomplete measurements only as a draft", () => {
    useTestSurveyForm([survey]).handleEditSurvey(survey);
    const form = useTestSurveyForm([survey]);
    form.setVolume({ ...form.volume, satuan: "m2" });
    expect(useTestSurveyForm([survey]).buildSurvey()).toMatchObject({ satuan: "m2", tinggi: undefined, luasVolume: 12 });
    form.setVolume({ ...form.volume, satuan: "m2", lebar: "" });
    expect(useTestSurveyForm([survey]).buildSurvey()).toMatchObject({ luasVolume: undefined });
    form.setStatus("Data Lengkap");
    expect(useTestSurveyForm([survey]).buildSurvey()).toBeNull();
  });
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
  it("displays only the newest review even when the API returns older notes first", async () => {
    api.reviews.mockResolvedValue({ data: { reviews: [{ id: "r2", decision: "DITOLAK", notes: "Lokasi belum sesuai", reviewedAt: "2028-04-02" }, { id: "r1", decision: "PERLU_REVISI", notes: "Lengkapi ukuran saluran", reviewedAt: "2028-04-04", reviewer: { nama: "Admin" } }], history: [] } });
    SurveyReviewNotes({ surveyId: "s-1" });
    state.effects[0]();
    await vi.waitFor(() => expect(api.reviews).toHaveBeenCalledWith("s-1"));
    state.index = 0;
    const tree = SurveyReviewNotes({ surveyId: "s-1" });
    expect(text(tree)).toContain("Lengkapi ukuran saluran");
    expect(text(tree)).toContain("Perlu Revisi");
    expect(text(tree)).not.toContain("Lokasi belum sesuai");
    expect(text(tree)).not.toContain("Ditolak");
  });
  it("reloads the latest review on demand", async () => {
    api.reviews
      .mockResolvedValueOnce({ data: { reviews: [{ id: "r1", decision: "PERLU_REVISI", notes: "Catatan lama", reviewedAt: "2028-04-04" }], history: [] } })
      .mockResolvedValueOnce({ data: { reviews: [{ id: "r2", decision: "PERLU_REVISI", notes: "Catatan terbaru", reviewedAt: "2028-04-05" }], history: [] } });
    SurveyReviewNotes({ surveyId: "s-1" });
    state.effects[0]();
    await vi.waitFor(() => expect(api.reviews).toHaveBeenCalledTimes(1));
    state.index = 0;
    const initialTree = SurveyReviewNotes({ surveyId: "s-1" });
    expect(text(initialTree)).toContain("Catatan lama");
    const refresh = elements(initialTree).find((element) => element.type === "button")!;
    refresh.props.onClick?.();
    await vi.waitFor(() => expect(api.reviews).toHaveBeenCalledTimes(2));
    state.index = 0;
    expect(text(SurveyReviewNotes({ surveyId: "s-1" }))).toContain("Catatan terbaru");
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
