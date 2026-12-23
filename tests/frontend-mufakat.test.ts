vi.mock("@/app/components/ui/ConfirmationProvider", () => ({
  useDraft: (_values: unknown[], close: () => void) => close,
  useConfirmation: () => ({ discard: (leave: () => void) => leave(), ask: vi.fn() }),
}));

import React, { type ReactElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FieldSurvey, Program, User } from "@/app/types";

const state = vi.hoisted(() => ({ index: 0, values: new Map<number, unknown>(), updates: new Map<number, ReturnType<typeof vi.fn>>() }));
const api = vi.hoisted(() => ({
  programs: { list: vi.fn(), update: vi.fn(), claim: vi.fn(), create: vi.fn() },
  surveys: { list: vi.fn(), create: vi.fn(), update: vi.fn(), convert: vi.fn(), links: vi.fn(), link: vi.fn(), uploadPhoto: vi.fn(), verify: vi.fn(), review: vi.fn() },
  excel: vi.fn(), pdf: vi.fn(),
}));
vi.mock("react", async (original) => ({
  ...await original<typeof import("react")>(),
  useState: (initial: unknown) => {
    const index = state.index++;
    const value = state.values.has(index) ? state.values.get(index) : typeof initial === "function" ? initial() : initial;
    const setter = vi.fn(); state.updates.set(index, setter);
    return [value, setter];
  },
  useEffect: vi.fn(), useCallback: (fn: unknown) => fn, useRef: (value: unknown) => ({ current: value }),
}));
vi.mock("@/lib/api", async (original) => ({
  ...await original<typeof import("@/lib/api")>(), programApi: api.programs, surveyApi: api.surveys,
}));
vi.mock("@/app/utils/report-export", () => ({ downloadReportExcel: api.excel, downloadReportPdf: api.pdf }));
import { ReportsView } from "@/app/components/views/ReportsView";
import { HistoryView } from "@/app/components/views/HistoryView";
import { ScheduleModal } from "@/app/components/modals/ScheduleModal";
import { ActivityModal } from "@/app/components/modals/ActivityModal";
import { useAppState } from "@/app/hooks/useAppState";
import { ApiClientError } from "@/lib/api/client";
import { assignmentHint, currency, getProgramYear } from "@/app/utils/helpers";

type Props = { children?: ReactNode; onSubmit?: (event: unknown) => void; onClick?: () => Promise<void>; value?: unknown; type?: string; readOnly?: boolean; targetLabel?: string };
function elements(node: ReactNode | Promise<ReactNode>): ReactElement<Props>[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!React.isValidElement<Props>(node)) return [];
  return [node, ...elements(node.props.children)];
}
function text(node: ReactNode | Promise<ReactNode>): string {
  if (Array.isArray(node)) return node.map(text).join(" ");
  if (React.isValidElement<Props>(node)) return text(node.props.children);
  return typeof node === "string" || typeof node === "number" ? String(node) : "";
}
const operator = { id: 7, nama: "Operator uji", role: "Operator" } as User;
const program = { id: 1, kode: "P-1", nama: "Drainase", kategori: "Drainase/TPT", lokasi: "Desa", periode: "2028", satuan: "m3", targetAwal: 24, target: 24, realisasi: 0, status: "Belum Dikerjakan", update: "", sumber: "", catatan: "", pagu: 1000, penggunaan: 0, panjang: 4, lebarJalan: 3, tinggi: 2, histories: [], costs: [], operatorPengelolaId: 7 } as Program;
const survey = { id: "s-1", kodeSurvey: "S-1", tanggal: "2028-01-01", surveyor: "Operator uji", surveyorId: 7, namaKegiatan: "Drainase", kategori: "Drainase/TPT", kecamatan: "Kecamatan", desaKelurahan: "Desa", detailLokasi: "Lokasi", kondisi: "Baik", tingkatUrgensi: "Rendah", uraianTemuan: "Temuan", rekomendasi: "Saran", status: "Data Lengkap", createdAt: "2028-01-01", panjang: 4, lebar: 3, tinggi: 2, luasVolume: 24, satuan: "m3" } as FieldSurvey;
beforeEach(() => {
  vi.clearAllMocks(); state.index = 0; state.values.clear(); state.updates.clear();
  api.programs.list.mockResolvedValue({ data: [], meta: { totalPages: 1 } });
  api.surveys.list.mockResolvedValue({ data: [], meta: { totalPages: 1 } });
  api.surveys.create.mockImplementation(async input => ({ data: { ...input, id: "s-1" } }));
  api.surveys.update.mockImplementation(async (id, input) => ({ data: { status: "SELESAI_SURVEY", ...input, id } }));
  api.surveys.links.mockResolvedValue({ data: [] });
  api.surveys.link.mockResolvedValue({ data: {} });
  api.programs.update.mockResolvedValue({ data: {} });
});
function useTestApp() {
  state.values.set(7, [program]); state.values.set(16, program);
  return useAppState({ currentUser: operator, onSessionChange: vi.fn(), hasDraft: () => false });
}
function submit(node: ReactNode | Promise<ReactNode>) {
  return elements(node).find((e) => e.type === "form")!.props.onSubmit!({ preventDefault: vi.fn() });
}

describe("Mufakat frontend roundtrips", () => {
  it("submits the same server row when a retry replays the earlier draft creation", async () => {
    const app = useTestApp();
    api.surveys.create.mockRejectedValueOnce(new TypeError("offline"))
      .mockResolvedValueOnce({ data: { ...survey, id: "server-id", status: "DRAFT" } });
    await expect(app.handleSaveSurvey({ ...survey, status: "Data Belum Lengkap" })).rejects.toThrow("offline");
    await app.handleSaveSurvey({ ...survey, uraianTemuan: "Data terbaru" });
    expect(api.surveys.create.mock.calls[1][1]).toEqual(api.surveys.create.mock.calls[0][1]);
    expect(api.surveys.update).toHaveBeenCalledExactlyOnceWith("server-id", expect.objectContaining({
      status: "SELESAI_SURVEY", kodeSurvey: survey.kodeSurvey, uraianTemuan: "Data terbaru",
    }));
  });
  it.each(["DRAFT", "PERLU_REVISI"])("keeps the form open when Admin returned the submission to %s during editing", async status => {
    state.values.set(9, [{ ...survey, workflowStatus: "SELESAI_SURVEY" }]);
    api.surveys.update.mockResolvedValueOnce({ data: { ...survey, status } });
    await expect(useTestApp().handleSaveSurvey(survey)).rejects.toThrow(/belum masuk antrean verifikasi/);
    expect(api.surveys.update).toHaveBeenCalledOnce();
    expect(api.surveys.update.mock.calls[0][1]).not.toHaveProperty("status");
  });
  it("submits a saved draft on the same ID and keeps the response when the next list read fails", async () => {
    const draft = { ...survey, status: "Data Belum Lengkap", workflowStatus: "DRAFT", rekomendasi: "" };
    state.values.set(9, [draft]);
    api.surveys.list.mockRejectedValueOnce(new Error("offline"));
    await useTestApp().handleSaveSurvey({ ...survey, rekomendasi: "" });
    expect(api.surveys.create).not.toHaveBeenCalled();
    expect(api.surveys.update).toHaveBeenCalledWith(survey.id, expect.objectContaining({
      status: "SELESAI_SURVEY", kodeSurvey: survey.kodeSurvey, rekomendasi: "",
    }));
    expect(api.surveys.update.mock.calls[0][1]).not.toHaveProperty("surveyorId");
    const apply = state.updates.get(9)!.mock.calls[0][0];
    expect(apply([draft])).toEqual([expect.objectContaining({
      id: survey.id, workflowStatus: "SELESAI_SURVEY", status: "Data Lengkap",
    })]);
  });
  it.each([
    ["PERLU_REVISI", "Data Belum Lengkap"],
    ["MENUNGGU_VERIFIKASI", "Data Lengkap"],
  ] as const)("preserves %s when editing without changing completeness", async (workflowStatus, status) => {
    const original = { ...survey, status, workflowStatus };
    state.values.set(9, [original]);
    api.surveys.update.mockResolvedValueOnce({ data: { ...survey, status: workflowStatus } });
    await useTestApp().handleSaveSurvey({ ...original, uraianTemuan: "Tambah ukuran" });
    expect(api.surveys.update.mock.calls[0][1]).not.toHaveProperty("status");
  });
  it("creates ordinary associations through links, never through reserved programId", async () => {
    await useTestApp().handleSaveSurvey({ ...survey, associatedProgramId: 12 } as FieldSurvey);
    expect(api.surveys.create.mock.calls[0][0]).not.toHaveProperty("programId");
    expect(api.surveys.create.mock.calls[0][1]).toEqual({ idempotencyKey: "S-1|2028-01-01" });
    expect(api.surveys.link).toHaveBeenCalledWith("s-1", { programId: 12, relationType: "RELATED" });
  });
  it("propagates save rejection so the operator form does not reset", async () => {
    api.surveys.create.mockRejectedValueOnce(new ApiClientError(400, { message: "Survey tidak valid", code: "VALIDATION_ERROR" }));
    await expect(useTestApp().handleSaveSurvey(survey)).rejects.toThrow("Survey tidak valid");
  });
  it("retries a partially saved association without creating another survey", async () => {
    api.surveys.link.mockRejectedValueOnce(new Error("Asosiasi gagal"));
    const app = useTestApp();
    const input = { ...survey, associatedProgramId: 12 };
    await expect(app.handleSaveSurvey(input)).rejects.toThrow("Asosiasi gagal");
    expect(api.surveys.create.mock.calls[0][0]).toMatchObject({ status: "DRAFT" });
    expect(api.surveys.update).not.toHaveBeenCalled();
    await app.handleSaveSurvey(input);
    expect(api.surveys.create).toHaveBeenCalledOnce();
    expect(api.surveys.update).toHaveBeenLastCalledWith("s-1", expect.objectContaining({ status: "SELESAI_SURVEY" }));
    expect(api.surveys.link.mock.invocationCallOrder[1]).toBeLessThan(api.surveys.update.mock.invocationCallOrder.at(-1)!);
  });
  it("retries the final submission without duplicating a completed attachment", async () => {
    const app = useTestApp();
    const photo = new File(["foto"], "bukti.png", { type: "image/png" });
    api.surveys.update.mockRejectedValueOnce(new Error("Terputus"));
    await expect(app.handleSaveSurvey(survey, photo)).rejects.toThrow("Terputus");
    await app.handleSaveSurvey(survey, photo);
    expect(api.surveys.create).toHaveBeenCalledOnce();
    expect(api.surveys.uploadPhoto).toHaveBeenCalledExactlyOnceWith("s-1", photo);
    expect(api.surveys.update).toHaveBeenLastCalledWith("s-1", expect.objectContaining({ status: "SELESAI_SURVEY" }));
  });
  it("keeps a submission in draft until the photo succeeds and retries on the original survey ID", async () => {
    const app = useTestApp();
    const photo = new File(["foto"], "bukti.png", { type: "image/png" });
    api.surveys.uploadPhoto.mockRejectedValueOnce(new Error("Unggah gagal")).mockResolvedValueOnce({ data: {} });
    await expect(app.handleSaveSurvey(survey, photo)).rejects.toThrow("Unggah gagal");
    expect(api.surveys.create.mock.calls[0][0]).toMatchObject({ status: "DRAFT" });
    expect(api.surveys.create.mock.calls[0][0]).not.toHaveProperty("foto");
    expect(api.surveys.update).not.toHaveBeenCalled();
    await app.handleSaveSurvey(survey, photo);
    expect(api.surveys.create).toHaveBeenCalledOnce();
    expect(api.surveys.uploadPhoto).toHaveBeenCalledTimes(2);
    expect(api.surveys.update).toHaveBeenLastCalledWith("s-1", expect.objectContaining({ status: "SELESAI_SURVEY" }));
  });
  it("sends null rather than omitting a cleared value or an unused height", async () => {
    state.values.set(9, [survey]);
    await useTestApp().handleSaveSurvey({ ...survey, satuan: "m2", tinggi: undefined, estimasiBiaya: undefined, koordinat: undefined });
    expect(api.surveys.update).toHaveBeenCalledWith("s-1", expect.objectContaining({ tinggi: null, estimasiBiaya: null, koordinat: null }));
  });
  it("sends the version that the Admin saw when verifying a survey", async () => {
    const app = useTestApp();
    const viewed = { ...survey, updatedAt: "2026-12-23T00:00:00.000Z" };
    api.surveys.verify.mockResolvedValueOnce({ data: { ...viewed, status: "DIVERIFIKASI" } });
    await app.handleVerifySurvey(viewed);
    expect(api.surveys.verify).toHaveBeenCalledWith("s-1", viewed.updatedAt);
  });
  it("forwards an explicit reassignment reason and does not drop the edited unit", async () => {
    state.values.set(14, program);
    await useTestApp().handleSaveActivity({ operatorPengelolaId: null, assignmentNotes: "Menunggu penanggung jawab baru", satuan: "m3" });
    expect(api.programs.update).toHaveBeenCalledWith(1, expect.objectContaining({ operatorPengelolaId: null, assignmentNotes: "Menunggu penanggung jawab baru", satuan: "m3" }));
  });
  it("keeps new master period unset and preserves the selected unit", async () => {
    await useTestApp().handleSaveActivity({ nama: "Drainase", satuan: "m3" });
    expect(api.programs.create).toHaveBeenCalledWith(expect.objectContaining({ periode: "", satuan: "m3", kode: expect.stringMatching(/^PKP-[a-f0-9-]{36}$/) }), expect.any(Object));
  });
  it("requires an explicit reassignment reason in the master form", async () => {
    state.values.set(7, "99");
    const save = vi.fn();
    await submit(ActivityModal({ activity: program, operators: [operator, { ...operator, id: 99 }], onSave: save, onClose: vi.fn() }));
    expect(save).not.toHaveBeenCalled();
  });
  it("submits a named reassignment with its reason", async () => {
    state.values.set(7, "99"); state.values.set(8, "Alih tugas wilayah");
    const save = vi.fn();
    await submit(ActivityModal({ activity: program, operators: [operator, { ...operator, id: 99 }], onSave: save, onClose: vi.fn() }));
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ operatorPengelolaId: 99, assignmentNotes: "Alih tugas wilayah" }));
  });
  it("does not silently clear a selected operator missing from the loaded options", async () => {
    const save = vi.fn();
    await submit(ActivityModal({ activity: program, operators: [], onSave: save, onClose: vi.fn() }));
    expect(save).not.toHaveBeenCalled();
  });
  it("forwards cubic survey height in both create and update calls", async () => {
    await useTestApp().handleSaveSurvey(survey);
    expect(api.surveys.create).toHaveBeenCalledWith(expect.objectContaining({ tinggi: 2, status: "SELESAI_SURVEY" }), { idempotencyKey: "S-1|2028-01-01" });
    state.index = 0; state.values.set(9, [survey]);
    await useTestApp().handleSaveSurvey(survey);
    expect(api.surveys.update).toHaveBeenCalledWith("s-1", expect.objectContaining({ tinggi: 2 }));
  });
  it("does not assign a calendar period or a year-based code during conversion", async () => {
    await expect(useTestApp().handleCreateProgramFromSurvey({ ...survey, workflowStatus: "DIVERIFIKASI" }, { operatorPengelolaId: null })).resolves.toBe(true);
    expect(api.surveys.convert).toHaveBeenCalledWith("s-1", expect.objectContaining({ periode: "", kode: expect.stringMatching(/^PKP-[a-f0-9-]{36}$/), operatorPengelolaId: null }));
  });
  it("keeps conversion open and stays on the survey when the server refuses it", async () => {
    api.surveys.convert.mockRejectedValueOnce(new Error("failed"));
    await expect(useTestApp().handleCreateProgramFromSurvey({ ...survey, workflowStatus: "DIVERIFIKASI" })).resolves.toBe(false);
    expect(state.updates.get(0)).not.toHaveBeenCalled();
  });
  it("forwards the operator period and explicit target revision reason", async () => {
    await useTestApp().handleSaveSchedule({ periode: "2029", target: 30, targetChangeReason: "Lingkup bertambah" });
    expect(api.programs.update).toHaveBeenCalledWith(1, expect.objectContaining({ periode: "2029", target: 30, targetChangeReason: "Lingkup bertambah" }));
  });
  it("does not attempt to claim an already owned activity after an unrelated conflict", async () => {
    api.programs.update.mockRejectedValueOnce(new ApiClientError(409, { message: "Target invalid", code: "TARGET_INVALID" }));
    await useTestApp().handleSaveSchedule({ periode: "2029" });
    expect(api.programs.claim).not.toHaveBeenCalled();
  });
  it("preserves the original baseline on a normal schedule save", () => {
    const save = vi.fn(); submit(ScheduleModal({ program, onSave: save, onClose: vi.fn() }));
    expect(save).toHaveBeenCalledOnce();
    expect(save.mock.calls[0][0]).not.toHaveProperty("targetAwal");
    expect(save.mock.calls[0][0]).toMatchObject({ target: 24, targetVolume: 24, tanggalMulai: "2028-01-01", tanggalSelesai: "2028-12-31" });
  });
  it("derives the activity period from the selected execution dates", () => {
    state.values.set(9, "2029-01-01"); state.values.set(10, "2029-12-31");
    const save = vi.fn(); submit(ScheduleModal({ program, onSave: save, onClose: vi.fn() }));
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ periode: "Januari–Desember 2029", tanggalMulai: "2029-01-01", tanggalSelesai: "2029-12-31" }));
  });
  it("blocks an explicit target change without a reason", () => {
    state.values.set(1, true); state.values.set(2, ""); state.values.set(3, "30");
    const save = vi.fn(); submit(ScheduleModal({ program, onSave: save, onClose: vi.fn() }));
    expect(save).not.toHaveBeenCalled();
  });
  it("submits the reason only for an explicit changed target", () => {
    state.values.set(1, true); state.values.set(2, "Lingkup bertambah"); state.values.set(3, "30");
    const save = vi.fn(); submit(ScheduleModal({ program, onSave: save, onClose: vi.fn() }));
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ target: 30, targetVolume: 30, targetChangeReason: "Lingkup bertambah" }));
    expect(save.mock.calls[0][0]).not.toHaveProperty("targetAwal");
  });
  it("does not invent execution dates when the period is unset", () => {
    const tree = ScheduleModal({ program: { ...program, periode: "" }, onSave: vi.fn(), onClose: vi.fn() });
    const dates = elements(tree).filter((e) => e.props.type === "date");
    expect(dates.map((e) => e.props.value)).toEqual(["", ""]);
  });
});

describe("A30 report dataset parity", () => {
  it("uses exactly the searched/year/category dataset for cards and Excel export", async () => {
    state.values.set(0, "Drainase"); state.values.set(1, "2028"); state.values.set(2, "Drainase/TPT");
    const rows = [program, { ...program, id: 2, nama: "Jalan", kategori: "Jalan Lingkungan", pagu: 9000 }, { ...program, id: 3, periode: "2027", pagu: 5000 }];
    const tree = ReportsView({ currentUser: { ...operator, role: "Admin" }, programs: rows, onNotify: vi.fn() });
    const content = text(tree);
    expect(content).toContain(currency(1000)); expect(content).not.toContain(currency(15000));
    const button = elements(tree).find((e) => e.type === "button" && text(e).includes("Unduh Laporan"))!;
    await button.props.onClick!();
    expect(api.excel).toHaveBeenCalledWith(expect.objectContaining({ programs: [program], yearFilter: "2028", categoryFilter: "Drainase/TPT" }));
  });
  it("excludes unassigned and other-owner activities from an operator report", async () => {
    const tree = ReportsView({ currentUser: operator, programs: [program, { ...program, id: 2, operatorPengelolaId: null }, { ...program, id: 3, operatorPengelolaId: 99 }], onNotify: vi.fn() });
    await elements(tree).find((e) => e.type === "button" && text(e).includes("Unduh Laporan"))!.props.onClick!();
    expect(api.excel).toHaveBeenCalledWith(expect.objectContaining({ programs: [program] }));
  });
  it("renders true zero totals after a filter has no matches", () => {
    state.values.set(0, "Tidak ada");
    const tree = ReportsView({ currentUser: operator, programs: [program], onNotify: vi.fn() });
    expect(text(tree)).toContain(currency(0)); expect(text(tree)).not.toContain(currency(1000));
  });
});

describe("penugasan dan periode kegiatan", () => {
  it("tidak menawarkan atau menyimpan operator nonaktif", async () => {
    const save = vi.fn();
    const modal = ActivityModal({ activity: program, operators: [{ ...operator, isActive: false }], onSave: save, onClose: vi.fn() });
    expect(text(modal)).not.toContain(operator.nama);
    await submit(modal);
    expect(save).not.toHaveBeenCalled();
  });
  it("mengabaikan angka tahun acak pada UUID dan membaca kode lama", () => {
    expect(getProgramYear({ kode: "PKP-abcde123-2026-4bbb-8888-abcdef123456" })).toBe("");
    expect(getProgramYear({ kode: "PKP-2025-1" })).toBe("2025");
    expect(getProgramYear({ kode: "PKP-2025-1", periode: "TA 2028" })).toBe("2028");
  });
  it("menampilkan status penugasan yang cocok dengan pengelola", () => {
    const assignments = [{operatorId: 8, status: "DITERIMA"}, {operatorId: 7, status: "DILEPAS"}, {operatorId: 7, status: "DITUGASKAN"}] as Program["assignments"];
    expect(assignmentHint({ ...program, assignments })).toBe("Menunggu konfirmasi operator");
  });
  it("tidak membuka kembali riwayat yang telah dilepas", () => {
    const view = HistoryView({ currentUser: operator, programs: [{ ...program, operatorPengelolaId: null }], selectedProgramId: 1, onSelectProgramId: vi.fn() });
    expect(text(view)).toContain("Belum ada kegiatan");
  });
  it("tidak membuka pilihan lama saat hasil filter kosong", () => {
    state.values.set(1, "2024");
    const view = HistoryView({ currentUser: operator, programs: [program], selectedProgramId: 1, onSelectProgramId: vi.fn() });
    expect(text(view)).toContain("Tidak ada kegiatan sesuai filter");
  });
});

it.each([
  { sumber: "Master", target: 0, satuan: "Unit", kategori: "Drainase/TPT" },
  { sumber: "Survei", target: 24, satuan: "Saluran", kategori: "Saluran Desa" },
])("menugaskan operator pertama tanpa alasan alih tugas dari $sumber", async (source) => {
  const activity = { ...program, ...source, kecamatan: "Kuningan", operatorPengelolaId: null };
  state.values.set(7, String(operator.id));
  const save = vi.fn();
  const modal = ActivityModal({ activity, operators: [operator], onSave: save, onClose: vi.fn() });
  await submit(modal);
  expect(save).toHaveBeenCalledWith(expect.objectContaining({ operatorPengelolaId: operator.id }));
  expect(save.mock.calls[0][0]).not.toHaveProperty("assignmentNotes");
  const options = elements(modal).filter(el => el.type === "option").map(el => el.props.value);
  expect(options).toEqual(expect.arrayContaining([source.kategori, source.satuan]));
});

describe("master submission identity", () => {
  it("keeps Unicode in JSON, reuses an ASCII key after network failure and creates a new ID on the next form", async () => {
    const app = useTestApp();
    const data = { nama: "Ruas A – B “Timur” 測試", operatorPengelolaId: 7 };
    const saved = async (input: object) => ({ data: { program: { ...input, id: 22, status: "BELUM_DIKERJAKAN" }, created: true } });
    api.programs.create.mockRejectedValueOnce(new Error("connection lost")).mockImplementationOnce(saved).mockImplementationOnce(saved);
    api.programs.list.mockRejectedValueOnce(new Error("offline"));
    await app.handleSaveActivity(data);
    await app.handleSaveActivity(data);
    await app.handleSaveActivity(data);
    const [first, retry, next] = api.programs.create.mock.calls;
    expect(first[0].nama).toBe(data.nama);
    expect(first[1].idempotencyKey).toMatch(/^[a-f0-9-]{36}$/);
    expect(retry).toEqual(first);
    expect(next[0].kode).not.toBe(first[0].kode);
    expect(next[1].idempotencyKey).not.toBe(first[1].idempotencyKey);
  });
  it("avoids a false success when the returned assignment belongs to another operator", async () => {
    api.programs.create.mockImplementationOnce(async input => ({
      data: { program: { ...input, operatorPengelolaId: 8 }, created: true },
    }));
    await useTestApp().handleSaveActivity({ nama: "Jalan", operatorPengelolaId: 7 });
    expect(state.updates.get(5)).toHaveBeenCalledWith({ type: "error", message: expect.stringMatching(/penugasan berbeda/) });
    expect(state.updates.get(13)).not.toHaveBeenCalledWith(false);
  });
});
