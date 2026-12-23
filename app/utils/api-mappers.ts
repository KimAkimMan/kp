import type { ApiUser, PublicProgram } from "@/lib/api/types";
import { fromDbLabel, SURVEY_STATUS_FROM_DB } from "@/lib/db-status";
import type { AdviceRecord, FieldSurvey, Program, Role, User } from "../types";
import { getSurveyWorkflow } from "./survey-workflow";

/**
 * Boundary mapping: enum backend (UPPER_SNAKE) dan DTO API tidak boleh bocor
 * ke komponen UI. Semua penerjemahan ke tipe tampilan dilakukan di sini.
 */
const ROLE_LABELS: Record<ApiUser["role"], Role> = {
  ADMIN: "Admin",
  OPERATOR: "Operator",
  PIMPINAN: "Pimpinan",
};

export const PROGRAM_STATUS_LABELS: Record<PublicProgram["status"], Program["status"]> = {
  BELUM_DIKERJAKAN: "Belum Dikerjakan",
  SEDANG_DIKERJAKAN: "Sedang Dikerjakan",
  SELESAI_DIKERJAKAN: "Selesai Dikerjakan",
};

export function mapApiUserToUser(user: ApiUser): User {
  return {
    id: user.id,
    nama: user.nama,
    email: user.email,
    role: ROLE_LABELS[user.role],
    ...(user.isActive === undefined ? {} : { isActive: user.isActive }),
  };
}

export function mapPublicProgramToProgram(program: PublicProgram): Program {
  return {
    id: program.id,
    kode: program.kode,
    nama: program.nama,
    namaKegiatan: program.nama,
    kategori: program.kategori,
    lokasi: program.lokasi,
    kecamatan: program.kecamatan ?? "",
    desaKelurahan: program.desaKelurahan ?? "",
    detailLokasi: program.detailLokasi ?? "",
    operatorPengelola: program.operatorPengelola ?? "Belum Ditugaskan",
    operatorPengelolaId: null,
    penanggungJawabDinas: null,
    periode: program.periode ?? "",
    satuan: program.satuan,
    targetAwal: program.target,
    target: program.target,
    targetVolume: program.target,
    realisasi: program.realisasi,
    realisasiVolume: program.realisasi,
    status: PROGRAM_STATUS_LABELS[program.status],
    update: program.updatedAt,
    sumber: "Dokumentasi Transparansi",
    catatan: "",
    pagu: Number(program.pagu) || 0,
    penggunaan: Number(program.penggunaan) || 0,
    penggunaanBiaya: Number(program.penggunaan) || 0,
    histories: [],
    costs: [],
  };
}

export function mapApiProgramToProgram(p: Record<string, unknown>): Program {
  const statusStr = String(p.status || "");
  const status: Program["status"] =
    statusStr === "SEDANG_DIKERJAKAN" || statusStr === "Sedang Dikerjakan"
      ? "Sedang Dikerjakan"
      : statusStr === "SELESAI_DIKERJAKAN" || statusStr === "Selesai Dikerjakan"
      ? "Selesai Dikerjakan"
      : "Belum Dikerjakan";

  return {
    id: Number(p.id),
    kode: String(p.kode || ""),
    nama: String(p.nama || ""),
    namaKegiatan: String(p.namaKegiatan || p.nama || ""),
    kategori: String(p.kategori || ""),
    lokasi: String(p.lokasi || ""),
    kecamatan: p.kecamatan ? String(p.kecamatan) : "",
    desaKelurahan: p.desaKelurahan ? String(p.desaKelurahan) : "",
    detailLokasi: p.detailLokasi ? String(p.detailLokasi) : "",
    operatorPengelola: p.operatorPengelola ? String(p.operatorPengelola) : "Belum Ditugaskan",
    operatorPengelolaId: p.operatorPengelolaId ? Number(p.operatorPengelolaId) : null,
    penanggungJawabDinas: p.penanggungJawabDinas ? String(p.penanggungJawabDinas) : null,
    periode: p.periode != null ? String(p.periode) : "",
    satuan: p.satuan ? String(p.satuan) : "Unit",
    targetAwal: Number(p.targetAwal ?? p.target ?? 0),
    target: Number(p.target ?? 0),
    targetVolume: Number(p.targetVolume ?? p.target ?? 0),
    realisasi: Number(p.realisasi ?? 0),
    realisasiVolume: Number(p.realisasiVolume ?? p.realisasi ?? 0),
    status,
    update: String(p.update || p.updatedAt || ""),
    sumber: String(p.sumber || ""),
    catatan: String(p.catatan || ""),
    pagu: Number(p.pagu ?? 0),
    penggunaan: Number(p.penggunaan ?? 0),
    penggunaanBiaya: Number(p.penggunaanBiaya ?? p.penggunaan ?? 0),
    penyedia: p.penyedia ? String(p.penyedia) : "",
    direktur: p.direktur ? String(p.direktur) : "",
    nilaiKontrak: p.nilaiKontrak !== undefined && p.nilaiKontrak !== null ? Number(p.nilaiKontrak) : null,
    noKontrak: p.noKontrak ? String(p.noKontrak) : null,
    jadwal: p.jadwal ? String(p.jadwal) : "",
    lebarJalan: p.lebarJalan ? Number(p.lebarJalan) : undefined,
    panjang: p.panjang ? Number(p.panjang) : undefined,
    tinggi: p.tinggi ? Number(p.tinggi) : undefined,
    kondisiJalan: p.kondisiJalan ? String(p.kondisiJalan) : undefined,
    tanggalMulai: p.tanggalMulai ? String(p.tanggalMulai) : undefined,
    tanggalSelesai: p.tanggalSelesai ? String(p.tanggalSelesai) : undefined,
    histories: Array.isArray(p.histories)
      ? (p.histories as Program["histories"])
      : [],
    costs: Array.isArray(p.costs) ? (p.costs as Program["costs"]) : [],
    assignments: Array.isArray(p.assignments)
      ? (p.assignments as Program["assignments"])
      : [],
  };
}

export function mapApiSurveyToSurvey(s: Record<string, unknown>): FieldSurvey {
  const programLinks = Array.isArray(s.programLinks) ? s.programLinks : [];
  const associatedProgram = programLinks.find((link) => {
    if (!link || typeof link !== "object") return false;
    return (link as { relationType?: unknown }).relationType !== "CONVERTED_TO_PROGRAM";
  });
  const associatedProgramId = associatedProgram && typeof associatedProgram === "object"
    ? Number((associatedProgram as { programId?: unknown }).programId)
    : undefined;
  const kondisiKey = String(s.kondisi || "").toUpperCase();
  const kondisi: FieldSurvey["kondisi"] =
    kondisiKey === "BAIK" || s.kondisi === "Baik"
      ? "Baik"
      : kondisiKey === "RUSAK_RINGAN" || s.kondisi === "Rusak Ringan"
      ? "Rusak Ringan"
      : kondisiKey === "RUSAK_SEDANG" || s.kondisi === "Rusak Sedang"
      ? "Rusak Sedang"
      : "Rusak Berat";

  const urgensiKey = String(s.tingkatUrgensi || "").toUpperCase();
  const tingkatUrgensi: FieldSurvey["tingkatUrgensi"] =
    urgensiKey === "RENDAH" || s.tingkatUrgensi === "Rendah"
      ? "Rendah"
      : urgensiKey === "SEDANG" || s.tingkatUrgensi === "Sedang"
      ? "Sedang"
      : "Tinggi / Mendesak";

  const statusKey = fromDbLabel(SURVEY_STATUS_FROM_DB, String(s.status ?? "").trim()).toUpperCase();
  const { canVerify, isVerified } = getSurveyWorkflow({ workflowStatus: statusKey });
  const status: FieldSurvey["status"] = canVerify || isVerified ? "Data Lengkap" : "Data Belum Lengkap";

  let formattedDate = "";
  if (s.tanggal) {
    try {
      // Canonical date is also used to reopen the operator's <input type="date">.
      formattedDate = new Date(String(s.tanggal)).toISOString().slice(0, 10);
    } catch {
      formattedDate = String(s.tanggal);
    }
  }

  return {
    id: String(s.id),
    kodeSurvey: String(s.kodeSurvey || ""),
    tanggal: formattedDate,
    surveyor: String(s.surveyor || ""),
    surveyorId: s.surveyorId ? Number(s.surveyorId) : undefined,
    workflowStatus: statusKey,
    submittedAt: s.submittedAt ? String(s.submittedAt) : undefined,
    updatedAt: s.updatedAt ? String(s.updatedAt) : undefined,
    programId: s.programId ? Number(s.programId) : null,
    associatedProgramId: Number.isSafeInteger(associatedProgramId) ? associatedProgramId : null,
    namaKegiatan: String(s.namaKegiatan || ""),
    kategori: String(s.kategori || ""),
    kecamatan: String(s.kecamatan || ""),
    desaKelurahan: String(s.desaKelurahan || ""),
    detailLokasi: String(s.detailLokasi || ""),
    koordinat: s.koordinat ? String(s.koordinat) : undefined,
    kondisi,
    panjang: s.panjang != null ? Number(s.panjang) : undefined,
    lebar: s.lebar != null ? Number(s.lebar) : undefined,
    tinggi: s.tinggi != null ? Number(s.tinggi) : undefined,
    luasVolume: s.luasVolume != null ? Number(s.luasVolume) : undefined,
    satuan: s.satuan ? String(s.satuan) : undefined,
    tipeKonstruksi: s.tipeKonstruksi ? String(s.tipeKonstruksi) : undefined,
    estimasiBiaya: s.estimasiBiaya != null ? Number(s.estimasiBiaya) : undefined,
    tingkatUrgensi,
    uraianTemuan: String(s.uraianTemuan || ""),
    rekomendasi: String(s.rekomendasi || ""),
    kontakPendamping: s.kontakPendamping ? String(s.kontakPendamping) : undefined,
    foto: Boolean(s.foto),
    fotoUrl: s.fotoUrl ? String(s.fotoUrl) : undefined,
    status,
    createdAt: s.createdAt ? String(s.createdAt) : "",
  };
}

export function mapApiAdviceToAdvice(a: Record<string, unknown>): AdviceRecord {
  const statusStr = String(a.status || "");
  const status =
    statusStr === "SUDAH_DITINDAKLANJUTI" || statusStr === "Sudah ditindaklanjuti"
      ? "Sudah ditindaklanjuti"
      : "Belum ditindaklanjuti";

  let formattedDate = "";
  if (a.tanggal) {
    try {
      formattedDate = new Date(String(a.tanggal)).toLocaleDateString("id-ID", {
        day: "2-digit",
        month: "long",
        year: "numeric",
      });
    } catch {
      formattedDate = String(a.tanggal);
    }
  }

  return {
    id: String(a.id),
    idKegiatan: Number(a.idKegiatan),
    namaKegiatan: String(a.namaKegiatan || ""),
    identitasPimpinan: String(a.identitasPimpinan || ""),
    pimpinanId: a.pimpinanId ? Number(a.pimpinanId) : null,
    operatorPenerima: String(a.operatorPenerima || ""),
    operatorId: a.operatorId ? Number(a.operatorId) : null,
    isi: String(a.isi || ""),
    tanggal: formattedDate,
    status,
  };
}
