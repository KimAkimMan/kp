import {
  nonNegativeNumber,
  optionalString,
  parseJsonObject,
  requiredString,
} from "@/lib/validation";
import { ApiError } from "@/lib/http/api-error";
import type { CreateProgramInput } from "./program.types";
import type { ProgramListFilters, UpdateProgramInput } from "./program.types";

function parseProgramDimensionsAndDates(input: Record<string, unknown>) {
  const result: Pick<CreateProgramInput, "panjang" | "lebarJalan" | "tinggi" | "tanggalMulai" | "tanggalSelesai"> = {};
  for (const field of ["panjang", "lebarJalan", "tinggi"] as const) {
    if (input[field] !== undefined) result[field] = input[field] === null ? null : nonNegativeNumber(input, field);
  }
  for (const field of ["tanggalMulai", "tanggalSelesai"] as const) {
    if (input[field] !== undefined) {
      const value = optionalString(input, field);
      if (value && Number.isNaN(Date.parse(value))) throw new ApiError("VALIDATION_ERROR", `Field ${field} harus berupa tanggal valid.`, 400);
      result[field] = value || null;
    }
  }
  return result;
}

export function parseCreateProgramInput(body: unknown): CreateProgramInput {
  const input = parseJsonObject(body);
  // Field yang hanya boleh diubah melalui action khusus (bukan create biasa).
  const BLOCKED_CREATE_FIELDS = new Set([
    "status", "realisasi", "realisasiVolume", "penggunaan", "penggunaanBiaya",
  ]);
  const inputKeys = Object.keys(input);
  const blocked = inputKeys.filter((k) => BLOCKED_CREATE_FIELDS.has(k));
  if (blocked.length > 0) {
    throw new ApiError(
      "VALIDATION_ERROR",
      `Field ${blocked.join(", ")} tidak dapat diisi saat create program. Gunakan action khusus (progress, cost, complete).`,
      400,
    );
  }
  return {
    kode: requiredString(input, "kode"),
    nama: requiredString(input, "nama"),
    kategori: requiredString(input, "kategori"),
    lokasi: requiredString(input, "lokasi"),
    periode: input.periode === "" ? "" : requiredString(input, "periode"),
    satuan: requiredString(input, "satuan"),
    target: nonNegativeNumber(input, "target") as number,
    targetChangeReason: input.targetChangeReason !== undefined ? requiredString(input, "targetChangeReason") : undefined,
    ...parseProgramDimensionsAndDates(input),
    // Pagu dan nilaiKontrak ditetapkan oleh operator bersama CV,
    // bukan oleh admin saat inisiasi. Default 0 / null.
    pagu:
      input.pagu !== undefined && input.pagu !== null
        ? nonNegativeNumber(input, "pagu", false) as number | undefined
        : undefined,
    nilaiKontrak:
      input.nilaiKontrak !== undefined && input.nilaiKontrak !== null
        ? nonNegativeNumber(input, "nilaiKontrak", false) as number | undefined
        : null,
    namaKegiatan: input.namaKegiatan !== undefined ? requiredString(input, "namaKegiatan") : undefined,
    kecamatan: optionalString(input, "kecamatan"),
    desaKelurahan: optionalString(input, "desaKelurahan"),
    detailLokasi: optionalString(input, "detailLokasi"),
    operatorPengelola: optionalString(input, "operatorPengelola"),
    operatorPengelolaId: input.operatorPengelolaId !== null && input.operatorPengelolaId !== undefined
      ? nonNegativeNumber(input, "operatorPengelolaId", false) as number | undefined
      : null,
    targetAwal: input.targetAwal !== undefined ? nonNegativeNumber(input, "targetAwal", false) as number | undefined : undefined,
    targetVolume: input.targetVolume !== undefined ? nonNegativeNumber(input, "targetVolume", false) as number | undefined : null,
    update: optionalString(input, "update"),
    sumber: optionalString(input, "sumber"),
    catatan: optionalString(input, "catatan"),
  };
}

/**
 * Mengonversi body request upsert program. Kunci penggabungan adalah `kode`:
 * jika program dengan kode tersebut sudah ada maka diperbarui, jika belum
 * maka dibuat baru. Semua field wajib create harus tersedia agar hasil create
 * tetap valid.
 */
export function parseUpsertProgramInput(body: unknown): CreateProgramInput {
  const raw = parseJsonObject(body);
  const input = parseCreateProgramInput(raw);
  // PUT existing tidak boleh menganggap field absen sebagai perintah reset.
  for (const field of ["operatorPengelolaId", "targetVolume", "nilaiKontrak"] as const) {
    if (raw[field] === undefined) delete input[field];
  }
  return input;
}

export function parseUpdateProgramInput(body: unknown): UpdateProgramInput {
  const input = parseJsonObject(body);
  const result: UpdateProgramInput = {};
  const strings = [
    "kode", "nama", "kategori", "lokasi", "periode", "satuan",
    "update", "sumber", "catatan",
  ] as const;
  for (const field of strings) {
    if (input[field] !== undefined) result[field] = requiredString(input, field) as never;
  }
  // Hanya kolom teks nullable di Program yang dapat dikosongkan lewat PATCH.
  // Field absen tetap absen; field wajib dan allowlist otorisasi tidak berubah.
  const nullableStrings = [
    "namaKegiatan", "kecamatan", "desaKelurahan", "detailLokasi", "operatorPengelola",
    "penanggungJawabDinas", "jadwal", "penyedia", "direktur", "noKontrak", "kondisiJalan",
  ] as const;
  for (const field of nullableStrings) {
    if (input[field] !== undefined) result[field] = (optionalString(input, field) || null) as never;
  }
  const numbers = [
    "target", "pagu", "targetAwal", "targetVolume", "realisasi", "realisasiVolume",
    "penggunaan", "penggunaanBiaya", "nilaiKontrak", "lebarJalan", "panjang", "tinggi",
  ] as const;
  for (const field of numbers) {
    if (input[field] !== undefined) {
      if (input[field] === null && ["nilaiKontrak", "lebarJalan", "panjang", "tinggi"].includes(field)) {
        result[field] = null as never;
      } else {
        result[field] = nonNegativeNumber(input, field) as never;
      }
    }
  }
  if (input.operatorPengelolaId !== undefined) {
    if (input.operatorPengelolaId !== null) {
      result.operatorPengelolaId = nonNegativeNumber(input, "operatorPengelolaId") as number;
    } else {
      result.operatorPengelolaId = null;
    }
  }
  for (const field of ["tanggalMulai", "tanggalSelesai"] as const) {
    if (input[field] !== undefined) {
      const value = optionalString(input, field);
      if (value && Number.isNaN(Date.parse(value))) {
        throw new ApiError("VALIDATION_ERROR", `Field ${field} harus berupa tanggal valid.`, 400);
      }
      result[field] = value || null;
    }
  }
  if (input.status !== undefined) {
    const status = requiredString(input, "status");
    if (!["BELUM_DIKERJAKAN", "SEDANG_DIKERJAKAN", "SELESAI_DIKERJAKAN"].includes(status)) {
      throw new ApiError("VALIDATION_ERROR", "Status program tidak valid.", 400);
    }
    result.status = status as UpdateProgramInput["status"];
  }
  for (const field of ["targetChangeReason", "assignmentNotes"] as const) {
    if (input[field] !== undefined) result[field] = requiredString(input, field);
  }
  if (Object.keys(result).length === 0) {
    throw new ApiError("VALIDATION_ERROR", "Tidak ada data yang diubah.", 400);
  }
  return result;
}

export function parseProgramListFilters(params: URLSearchParams): ProgramListFilters {
  const status = params.get("status") ?? undefined;
  if (status && !["BELUM_DIKERJAKAN", "SEDANG_DIKERJAKAN", "SELESAI_DIKERJAKAN"].includes(status)) {
    throw new ApiError("VALIDATION_ERROR", "Status program tidak valid.", 400);
  }
  const operatorId = params.get("operatorId");
  return {
    status: status as ProgramListFilters["status"],
    kecamatan: params.get("kecamatan") ?? undefined,
    search: params.get("search")?.trim() || undefined,
    operatorId: operatorId ? Number(operatorId) : undefined,
  };
}
