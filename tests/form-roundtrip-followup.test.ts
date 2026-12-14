vi.mock("@/app/components/ui/ConfirmationProvider", () => ({
  useDraft: (_values: unknown[], close: () => void) => close,
  useConfirmation: () => ({ discard: (leave: () => void) => leave(), ask: vi.fn() }),
}));

import React, { type ReactElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FieldSurvey, Program } from "@/app/types";
import { programApi } from "@/modules/programs/program.client";
import type { CreateProgressInput } from "@/lib/api/types";
import { apiClient } from "@/lib/api/client";
import { parseUpdateProgramInput } from "@/modules/programs/program.schema";
import { ScheduleModal } from "@/app/components/modals/ScheduleModal";
import { AdminSurveyConversionModal } from "@/app/components/views/admin-survey/AdminSurveyConversionModal";

vi.mock("@/lib/api/client", () => ({ apiClient: { post: vi.fn() } }));
// Exercise the real submit handlers with deterministic initial hook state, without a browser.
vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return { ...actual, useState: (initial: unknown) => [typeof initial === "function" ? initial() : initial, vi.fn()] };
});

type ElementProps = { children?: ReactNode; onSubmit?: (event: React.FormEvent) => void; label?: string; value?: unknown; readOnly?: boolean; disabled?: boolean };
function elements(node: ReactNode): ReactElement<ElementProps>[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!React.isValidElement<ElementProps>(node)) return [];
  return [node, ...elements(node.props.children)];
}
function scheduleTree(props: React.ComponentProps<typeof ScheduleModal>): ReactNode {
  return ScheduleModal(props) as ReactNode;
}
function submit(node: ReactNode) {
  const form = elements(node).find((element) => element.type === "form");
  expect(form).toBeDefined();
  form!.props.onSubmit!({ preventDefault: vi.fn() } as unknown as React.FormEvent);
}
const program: Program = {
  id: 1, kode: "P-1", nama: "Kegiatan", kategori: "Drainase/TPT", lokasi: "Desa",
  periode: "Januari–Desember 2026", satuan: "m3", targetAwal: 24, target: 24,
  realisasi: 0, status: "Belum Dikerjakan", update: "", sumber: "", catatan: "",
  pagu: 1000, penggunaan: 0, panjang: 4, lebarJalan: 3, tinggi: 2, histories: [], costs: [],
};
const survey: FieldSurvey = {
  id: "s-1", kodeSurvey: "S-1", tanggal: "2026-01-01", surveyor: "Operator",
  namaKegiatan: "Survey", kategori: "Drainase/TPT", kecamatan: "Kecamatan sumber",
  desaKelurahan: "Desa sumber", detailLokasi: "Lokasi sumber", kondisi: "Baik",
  tingkatUrgensi: "Rendah", uraianTemuan: "Temuan", rekomendasi: "Rekomendasi",
  status: "Data Lengkap", createdAt: "2026-01-01",
};

beforeEach(() => vi.clearAllMocks());

describe("form roundtrip follow-up", () => {
  it.each([undefined, []])("preserves already uploaded progress metadata without new files (%s)", async (files) => {
    const input: CreateProgressInput = { satuan: "m3", status: "SEDANG_DIKERJAKAN", tanggal: "2026-01-01", tahap: "Awal", nilai: 1, keterangan: "Progres", storageKey: "existing/photo.jpg", originalName: "photo.jpg" };
    await programApi.addProgress(1, input, files);
    expect(apiClient.post).toHaveBeenCalledExactlyOnceWith("/programs/1/progress", input);
  });

  it("does not synthesize null metadata for a progress report without photos", async () => {
    const input: CreateProgressInput = { satuan: "m3", status: "SEDANG_DIKERJAKAN", tanggal: "2026-01-01", tahap: "Awal", nilai: 1, keterangan: "Progres" };
    await programApi.addProgress(1, input);
    expect(apiClient.post).toHaveBeenCalledExactlyOnceWith("/programs/1/progress", input);
  });

  it.each(["penyedia", "direktur", "noKontrak", "jadwal", "kondisiJalan", "penanggungJawabDinas", "operatorPengelola", "namaKegiatan", "kecamatan", "desaKelurahan", "detailLokasi"])("allows clearing nullable string %s without changing omitted fields", (field) => {
    for (const value of [null, "", "   "]) expect(parseUpdateProgramInput({ [field]: value })).toEqual({ [field]: null });
    expect(parseUpdateProgramInput({ [field]: "  isi  " })).toEqual({ [field]: "isi" });
    expect(() => parseUpdateProgramInput({ [field]: 42 })).toThrow();
    expect(parseUpdateProgramInput({ target: 2 })).toEqual({ target: 2 });
  });

  it.each(["kode", "nama", "kategori", "lokasi", "periode", "satuan", "update", "sumber", "catatan"])("keeps non-null string %s strict", (field) => {
    for (const value of [null, "", "   "]) expect(() => parseUpdateProgramInput({ [field]: value })).toThrow();
  });

  it.each(["Drainase/TPT", "Konstruksi Lainnya", "Jalan Lingkungan"])("submits dimensions for m3 in %s", (kategori) => {
    const onSave = vi.fn();
    submit(scheduleTree({ program: { ...program, kategori, targetAwal: 0 }, onClose: vi.fn(), onSave }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ panjang: 4, lebarJalan: 3, tinggi: 2, targetAwal: 24 }));
  });

  it.each(["m'", "Unit"])("does not require road width when unit %s has no width dimension", (satuan) => {
    const onSave = vi.fn();
    submit(scheduleTree({ program: { ...program, kategori: "Jalan Lingkungan", satuan, lebarJalan: undefined, tinggi: undefined }, onClose: vi.fn(), onSave }));
    expect(onSave).toHaveBeenCalledOnce();
  });

  it("roundtrips a schedule with blank optional contract fields through the real parser", () => {
    const onSave = vi.fn();
    submit(scheduleTree({ program, onClose: vi.fn(), onSave }));
    expect(parseUpdateProgramInput(onSave.mock.calls[0][0])).toMatchObject({
      penyedia: null, direktur: null, noKontrak: null, panjang: 4, lebarJalan: 3, tinggi: 2,
    });
  });

  it("preserves source-survey dimensions for non-road schedules", () => {
    const onSave = vi.fn();
    submit(scheduleTree({ program: { ...program, targetAwal: 0 }, sourceSurvey: { ...survey, satuan: "m3", panjang: 5, lebar: 4, tinggi: 3 }, onClose: vi.fn(), onSave }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ panjang: 5, lebarJalan: 4, tinggi: 3, targetAwal: 60 }));
  });

  it.each(["panjang", "lebarJalan", "tinggi"] as const)("still rejects missing required m3 dimension %s", (dimension) => {
    const onSave = vi.fn();
    submit(scheduleTree({ program: { ...program, targetAwal: 0, [dimension]: undefined }, onClose: vi.fn(), onSave }));
    expect(onSave).not.toHaveBeenCalled();
  });

  it("derives the activity period from dates and renders it read-only", () => {
    const onSave = vi.fn();
    const tree = scheduleTree({ program, onClose: vi.fn(), onSave });
    expect(elements(tree).some((element) => element.type === "input" && element.props.value === program.periode && element.props.readOnly === true)).toBe(true);
    submit(tree);
    expect(onSave.mock.calls[0][0]).toHaveProperty("periode", program.periode);
  });

  it("shows survey-owned conversion category and location read-only and submits their source values", () => {
    const onConfirm = vi.fn();
    const tree = AdminSurveyConversionModal({
      convertingSurvey: { ...survey, workflowStatus: "DIVERIFIKASI" }, operators: [], convertedNama: "Nama baru", setConvertedNama: vi.fn(),
      convertedKategori: "Stale category", setConvertedKategori: vi.fn(), convertedPagu: "1000", setConvertedPagu: vi.fn(),
      convertedTarget: 24, setConvertedTarget: vi.fn(), convertedSatuan: "m3", setConvertedSatuan: vi.fn(),
      convertedKecamatan: "Stale district", setConvertedKecamatan: vi.fn(), convertedDesa: "Stale village", setConvertedDesa: vi.fn(),
      convertedDetailLokasi: "Stale location", setConvertedDetailLokasi: vi.fn(), convertedOperatorId: "unassigned", setConvertedOperatorId: vi.fn(),
      onClose: vi.fn(), onConfirm,
    });
    for (const value of [survey.kategori, survey.kecamatan, survey.desaKelurahan, survey.detailLokasi]) {
      expect(elements(tree).some((element) => element.props.value === value && element.props.readOnly)).toBe(true);
    }
    submit(tree);
    expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ kategori: survey.kategori, kecamatan: survey.kecamatan, desaKelurahan: survey.desaKelurahan, detailLokasi: survey.detailLokasi, nama: "Nama baru", pagu: 1000, target: 24, satuan: "m3" }));
  });
});
