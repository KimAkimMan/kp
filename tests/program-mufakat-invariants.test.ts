import { describe, expect, it } from "vitest";
import type { Program } from "@/generated/prisma/client";
import { normalizeProgramMutation } from "@/modules/programs/program-mutation.guard";
import { parseCreateProgramInput, parseUpdateProgramInput, parseUpsertProgramInput } from "@/modules/programs/program.schema";

const row = (extra: Record<string, unknown> = {}) => ({
  id: 1, target: 24, targetVolume: 24, targetAwal: 24, realisasi: 5, realisasiVolume: 5,
  pagu: 100, penggunaan: 20, penggunaanBiaya: 20, nilaiKontrak: 90,
  satuan: "m3", panjang: 4, lebarJalan: 3, tinggi: 2,
  tanggalMulai: new Date("2027-01-01"), tanggalSelesai: new Date("2027-12-31"),
  ...extra,
} as unknown as Program);
const create = { kode: "K", nama: "Drainase", kategori: "Drainase", lokasi: "Desa", periode: "2027", satuan: "Unit", target: 0 };

describe("program mufakat target, dimensi, nullable dan jadwal", () => {
  it("mengizinkan master draft target nol dan periode kosong eksplisit, PATCH periode tetap ketat", () => {
    const input = parseCreateProgramInput({ ...create, periode: "" });
    expect(normalizeProgramMutation(input)).toMatchObject({ target: 0, targetVolume: 0, periode: "" });
    expect(() => parseUpdateProgramInput({ periode: "" })).toThrow();
  });
  it("menolak dua target yang berbeda", () => {
    expect(() => normalizeProgramMutation({ target: 24, targetVolume: 25 }, row())).toThrow(/harus sama/);
  });
  it.each(["target", "targetVolume"] as const)("%s adalah alias nilai kanonis, membutuhkan alasan revisi", (field) => {
    expect(() => normalizeProgramMutation({ [field]: 30 }, row())).toThrow(/Alasan/);
    expect(normalizeProgramMutation({ [field]: 30, targetChangeReason: "Perubahan lingkup" }, row()))
      .toMatchObject({ target: 30, targetVolume: 30 });
  });
  it("menjaga baseline pada simpan biasa dan menerima baseline unchanged setelah progres", () => {
    expect(normalizeProgramMutation({ catatan: "Catatan" }, row())).not.toHaveProperty("targetAwal");
    expect(normalizeProgramMutation({ targetAwal: 24, target: 24 }, row())).toMatchObject({ targetAwal: 24 });
  });
  it("menerima baseline unchanged data legacy tanpa memaksa isi ulang dimensi", () => {
    expect(normalizeProgramMutation({ targetAwal: 24 }, row({ panjang: null }))).toMatchObject({ targetAwal: 24 });
  });
  it.each([0, 4])("target %s tidak bisa di bawah realisasi termasuk nol", (target) => {
    expect(() => normalizeProgramMutation({ target, targetChangeReason: "Revisi" }, row())).toThrow(/realisasi/);
  });
  it.each(["target", "targetVolume"] as const)("%s positif tidak dapat dikembalikan ke nol sebelum ada progres", (field) => {
    expect(() => normalizeProgramMutation({ [field]: 0, targetChangeReason: "Koreksi" }, row({ realisasi: 0, realisasiVolume: 0 })))
      .toThrow(/lebih besar dari nol/);
  });
  it.each(["target", "targetVolume"] as const)("%s yang membulat ke nol ditolak saat penetapan pertama", (field) => {
    expect(() => normalizeProgramMutation({ [field]: 0.0004 }, row({
      satuan: "Unit", target: 0, targetVolume: 0, targetAwal: 0, realisasi: 0, realisasiVolume: 0,
    }))).toThrow(/presisi/);
  });
  it("create tidak menyamarkan target positif terlalu kecil sebagai draft nol", () => {
    expect(() => normalizeProgramMutation({ ...create, target: 0.0004 })).toThrow(/presisi/);
    expect(normalizeProgramMutation({ ...create, target: 0.001 })).toMatchObject({ target: 0.001, targetAwal: 0.001, targetVolume: 0.001 });
  });
  it("simpan catatan legacy target nol tidak mengubah baseline historis secara implisit", () => {
    expect(normalizeProgramMutation({ catatan: "Tinjauan Admin" }, row({ target: 0, targetVolume: 0, realisasi: 0, realisasiVolume: 0 })))
      .toEqual({ catatan: "Tinjauan Admin" });
  });
  it("baseline positif tetap immutable sekalipun diberi alasan dan belum ada progres", () => {
    expect(() => normalizeProgramMutation({ targetAwal: 30, targetChangeReason: "Revisi" }, row({ realisasi: 0 }))).toThrow(/historis/);
  });
  it.each(["m2", "m'", "Unit"])("melarang ganti satuan ke %s setelah progres", (satuan) => {
    expect(() => normalizeProgramMutation({ satuan }, row())).toThrow(/Satuan/);
  });
  it("mengenali ejaan satuan ekuivalen tanpa memaksa konversi", () => {
    expect(normalizeProgramMutation({ satuan: "m³" }, row())).toMatchObject({ satuan: "m³" });
  });
  it("dimensi tersimpan tidak dapat berubah diam-diam setelah realisasi", () => {
    expect(() => normalizeProgramMutation({ panjang: 5 }, row())).toThrow(/baseline/);
  });
  it.each([
    ["m'", { panjang: 4 }, 4], ["m", { panjang: 4 }, 4],
    ["m2", { panjang: 4, lebarJalan: 3 }, 12], ["m²", { panjang: 4, lebarJalan: 3 }, 12],
    ["m3", { panjang: 4, lebarJalan: 3, tinggi: 2 }, 24],
    ["ha", { panjang: 200, lebarJalan: 100 }, 2],
  ] as const)("menghitung baseline nonjalan %s di server", (satuan, dimensions, target) => {
    const parsed = parseCreateProgramInput({ ...create, satuan, target, ...dimensions });
    expect(normalizeProgramMutation(parsed)).toMatchObject({ ...dimensions, targetAwal: target, targetVolume: target });
  });
  it("menolak target awal yang tidak sesuai hasil dimensi", () => {
    expect(() => normalizeProgramMutation({ ...create, satuan: "m3", panjang: 4, lebarJalan: 3, tinggi: 2, target: 30 })).toThrow(/dimensi/);
  });
  it("mengizinkan dimensi belum lengkap hanya untuk draft target nol", () => {
    expect(normalizeProgramMutation({ ...create, satuan: "m3" })).toMatchObject({ target: 0 });
    expect(() => normalizeProgramMutation({ ...create, satuan: "m3", target: 2 })).toThrow(/dimensi/);
  });
  it.each([parseCreateProgramInput, parseUpsertProgramInput])("menolak baseline positif tanpa dimensi walau target berjalan nol", (parse) => {
    const input = parse({ ...create, satuan: "m3", target: 0, targetAwal: 24 });
    expect(() => normalizeProgramMutation(input)).toThrow(/dimensi/);
  });
  it("mengisi baseline draft awal tanpa mengubah baseline historis pada revisi target", () => {
    expect(normalizeProgramMutation({ satuan: "m3", panjang: 4, lebarJalan: 3, tinggi: 2, target: 24 }, row({
      target: 0, targetAwal: 0, realisasi: 0, panjang: null, lebarJalan: null, tinggi: null,
    }))).toMatchObject({ targetAwal: 24, target: 24, targetVolume: 24 });
  });
  it.each([
    ["PATCH", parseUpdateProgramInput], ["PUT", parseUpsertProgramInput],
  ] as const)("%s tidak dapat menetapkan target pertama berbeda dari dimensi meskipun ada alasan", (_method, parse) => {
    const input = parse({ ...create, satuan: "m3", panjang: 4, lebarJalan: 3, tinggi: 2, target: 100, targetChangeReason: "Lingkup baru" });
    expect(() => normalizeProgramMutation(input, row({ target: 0, targetVolume: 0, targetAwal: 0, realisasi: 0, realisasiVolume: 0 })))
      .toThrow(/dimensi/);
  });
  it("alias targetVolume tidak dapat melewati kesesuaian dimensi saat penetapan pertama", () => {
    expect(() => normalizeProgramMutation({ targetVolume: 100 }, row({ target: 0, targetVolume: 0, targetAwal: 0, realisasi: 0, realisasiVolume: 0 })))
      .toThrow(/dimensi/);
  });
  it("draft nol masih dapat menyimpan dimensi yang belum lengkap tanpa membentuk baseline", () => {
    expect(normalizeProgramMutation({ target: 0, panjang: 4 }, row({
      target: 0, targetVolume: 0, targetAwal: 0, realisasi: 0, realisasiVolume: 0, panjang: null, lebarJalan: null, tinggi: null,
    }))).toEqual({ target: 0, targetVolume: 0, panjang: 4 });
  });
  it("validasi kontrak memakai gabungan existing+PATCH bukan hanya field baru", () => {
    expect(() => normalizeProgramMutation({ pagu: 80 }, row())).toThrow(/kontrak/);
    expect(() => normalizeProgramMutation({ nilaiKontrak: 101 }, row())).toThrow(/kontrak/);
    expect(normalizeProgramMutation({ nilaiKontrak: null, pagu: 80 }, row())).toMatchObject({ nilaiKontrak: null });
  });
  it("pagu tidak boleh di bawah penggunaan terkini", () => {
    expect(() => normalizeProgramMutation({ pagu: 19 }, row())).toThrow(/penggunaan/);
  });
  it.each([
    { tanggalMulai: "2028-01-01" }, { tanggalSelesai: "2026-12-31" },
  ])("validasi tanggal memakai gabungan existing+patch %j", (input) => {
    expect(() => normalizeProgramMutation(input, row())).toThrow(/Tanggal mulai/);
  });
  it("tanggal/null/dimensi nonjalan dan kontrak nullable lolos parser tanpa hilang", () => {
    expect(parseUpdateProgramInput({ tanggalMulai: "", tanggalSelesai: null, nilaiKontrak: null, panjang: 4, lebarJalan: 3, tinggi: 2, penyedia: "", direktur: "", noKontrak: null }))
      .toEqual({ tanggalMulai: null, tanggalSelesai: null, nilaiKontrak: null, panjang: 4, lebarJalan: 3, tinggi: 2, penyedia: null, direktur: null, noKontrak: null });
  });
  it("PUT tidak menganggap kontrak dan owner absen sebagai perintah clear", () => {
    const parsed = parseUpsertProgramInput(create);
    expect(parsed).not.toHaveProperty("nilaiKontrak");
    expect(parsed).not.toHaveProperty("operatorPengelolaId");
    expect(parsed).not.toHaveProperty("targetVolume");
    expect(parseUpsertProgramInput({ ...create, nilaiKontrak: null })).toHaveProperty("nilaiKontrak", null);
  });
  it("alasan revisi target dan assignment diteruskan parser, spasi ditolak", () => {
    expect(parseUpdateProgramInput({ targetChangeReason: " Revisi lingkup ", assignmentNotes: " Rotasi " }))
      .toEqual({ targetChangeReason: "Revisi lingkup", assignmentNotes: "Rotasi" });
    expect(() => parseUpdateProgramInput({ targetChangeReason: " " })).toThrow();
  });
});
