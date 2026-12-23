import { ApiError } from "@/lib/http/api-error";
import { isCalendarDate, nonNegativeNumber, optionalString, parseJsonObject, requiredString } from "@/lib/validation";
import type { SurveyInput } from "./survey.types";

const enumValues = {
  kondisi: ["BAIK", "RUSAK_RINGAN", "RUSAK_SEDANG", "RUSAK_BERAT"],
  tingkatUrgensi: ["RENDAH", "SEDANG", "TINGGI_MENDESAK"],
  status: [
    "DRAFT",
    "SELESAI_SURVEY",
    "MENUNGGU_VERIFIKASI",
    "PERLU_REVISI",
    "DIVERIFIKASI",
    "DIKONVERSI",
  ],
} as const;

function enumField<T extends string>(input: Record<string, unknown>, field: string, values: readonly T[]): T {
  const value = requiredString(input, field);
  if (!values.includes(value as T)) throw new ApiError("VALIDATION_ERROR", `${field} tidak valid.`, 400);
  return value as T;
}

export function parseSurveyVersion(body: unknown): Date {
  const value = requiredString(parseJsonObject(body), "expectedUpdatedAt");
  const date = new Date(value);
  if (!Number.isFinite(date.getTime()) || date.toISOString() !== value) {
    throw new ApiError("VALIDATION_ERROR", "Gunakan nilai updatedAt dari survey yang ditinjau.", 400);
  }
  return date;
}

function surveyDate(input: Record<string, unknown>) {
  const value = requiredString(input, "tanggal");
  if (!isCalendarDate(value)) {
    throw new ApiError("VALIDATION_ERROR", "Tanggal survey harus berupa tanggal kalender yang valid (YYYY-MM-DD).", 400);
  }
  return value;
}

export function parseSurveyInput(body: unknown, partial = false): SurveyInput {
  const input = parseJsonObject(body);
  if (input.programId !== undefined && (partial || input.programId !== null)) {
    throw new ApiError("SURVEY_PROGRAM_RESERVED", "programId hanya diisi oleh konversi formal. Gunakan link survey-kegiatan untuk asosiasi biasa; relasi lama tidak diubah.", 400);
  }
  if (input.status === "PERLU_REVISI") {
    throw new ApiError("VALIDATION_ERROR", "Gunakan aksi review dengan alasan untuk meminta revisi survey.", 400);
  }
  const required = (field: string) => requiredString(input, field);
  const optionalNumber = (field: string) =>
    input[field] === undefined || input[field] === null ? null : nonNegativeNumber(input, field, false) ?? null;
  // The form sends an empty string for this optional, non-nullable column.
  const rekomendasi = optionalString(input, "rekomendasi") ?? "";
  if (partial) {
    const result: Record<string, unknown> = {};
    if (input.tanggal !== undefined) result.tanggal = surveyDate(input);
    for (const field of [
      "kodeSurvey", "surveyor", "namaKegiatan", "kategori", "kecamatan",
      "desaKelurahan", "detailLokasi", "uraianTemuan",
    ]) {
      if (input[field] !== undefined) result[field] = required(field);
    }
    for (const field of ["koordinat", "satuan", "tipeKonstruksi", "kontakPendamping", "fotoUrl"]) {
      if (input[field] !== undefined) result[field] = optionalString(input, field) || null;
    }
    if (input.rekomendasi !== undefined) result.rekomendasi = rekomendasi;
    for (const field of ["surveyorId", "programId", "panjang", "lebar", "tinggi", "luasVolume", "estimasiBiaya"]) {
      if (input[field] !== undefined) result[field] = optionalNumber(field);
    }
    if (input.kondisi !== undefined) result.kondisi = enumField(input, "kondisi", enumValues.kondisi);
    if (input.tingkatUrgensi !== undefined) result.tingkatUrgensi = enumField(input, "tingkatUrgensi", enumValues.tingkatUrgensi);
    if (input.status !== undefined) {
      // Status terminal/verifikasi (DIVERIFIKASI, DIKONVERSI) hanya boleh diubah
      // melalui action khusus (verify, convert), tidak lewat CRUD biasa.
      const statusValue = requiredString(input, "status");
      const terminalStatuses = ["DIVERIFIKASI", "DIKONVERSI"];
      if (terminalStatuses.includes(statusValue)) {
        throw new ApiError(
          "VALIDATION_ERROR",
          `Status ${statusValue} tidak dapat diubah melalui CRUD. Gunakan aksi verifikasi atau konversi survey.`,
          400,
        );
      }
      result.status = enumField(input, "status", enumValues.status);
    }
    if (input.foto !== undefined && typeof input.foto !== "boolean") throw new ApiError("VALIDATION_ERROR", "Field foto harus boolean.", 400);
    if (Object.keys(result).length === 0) throw new ApiError("VALIDATION_ERROR", "Tidak ada data yang diubah.", 400);
    return result as SurveyInput;
  }
  return {
    id: optionalString(input, "id"),
    kodeSurvey: optionalString(input, "kodeSurvey") ?? "",
    tanggal: surveyDate(input),
    surveyor: required("surveyor"),
    surveyorId: optionalNumber("surveyorId"),
    programId: null,
    namaKegiatan: required("namaKegiatan"),
    kategori: required("kategori"),
    kecamatan: required("kecamatan"),
    desaKelurahan: required("desaKelurahan"),
    detailLokasi: required("detailLokasi"),
    koordinat: optionalString(input, "koordinat") ?? null,
    kondisi: input.kondisi !== undefined ? enumField(input, "kondisi", enumValues.kondisi) : "RUSAK_SEDANG",
    panjang: optionalNumber("panjang"),
    lebar: optionalNumber("lebar"),
    tinggi: optionalNumber("tinggi"),
    luasVolume: optionalNumber("luasVolume"),
    satuan: optionalString(input, "satuan") ?? null,
    tipeKonstruksi: optionalString(input, "tipeKonstruksi") ?? null,
    estimasiBiaya: optionalNumber("estimasiBiaya"),
    tingkatUrgensi: input.tingkatUrgensi !== undefined ? enumField(input, "tingkatUrgensi", enumValues.tingkatUrgensi) : "TINGGI_MENDESAK",
    uraianTemuan: required("uraianTemuan"),
    rekomendasi,
    kontakPendamping: optionalString(input, "kontakPendamping") ?? null,
    fotoUrl: (() => {
      const url = optionalString(input, "fotoUrl");
      if (url !== null && url !== undefined && url.length > 5_000_000) {
        throw new ApiError(
          "VALIDATION_ERROR",
          "URL foto terlalu panjang (maksimal 5MB teks).",
          400,
        );
      }
      return url ?? null;
    })(),
    status: input.status !== undefined ? (() => {
      const statusValue = requiredString(input, "status");
      const terminalStatuses = ["DIVERIFIKASI", "DIKONVERSI"];
      if (terminalStatuses.includes(statusValue)) {
        throw new ApiError(
          "VALIDATION_ERROR",
          `Status ${statusValue} tidak dapat diatur saat membuat survey. Gunakan aksi verifikasi atau konversi survey.`,
          400,
        );
      }
      return enumField(input, "status", enumValues.status);
    })() : "MENUNGGU_VERIFIKASI",
  };
}
