import { ApiError } from "@/lib/http/api-error";
import { nonNegativeNumber, optionalString, parseJsonObject, requiredString } from "@/lib/validation";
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

export function parseSurveyInput(body: unknown, partial = false): SurveyInput {
  const input = parseJsonObject(body);
  if (input.programId !== undefined && (partial || input.programId !== null)) {
    throw new ApiError("SURVEY_PROGRAM_RESERVED", "programId hanya diisi oleh konversi formal. Gunakan link survey-kegiatan untuk asosiasi biasa; relasi lama tidak diubah.", 400);
  }
  if (input.status === "PERLU_REVISI") {
    throw new ApiError("VALIDATION_ERROR", "Gunakan aksi review dengan alasan untuk meminta revisi survey.", 400);
  }
  const required = (field: string) => requiredString(input, field);
  const dateValue = input.tanggal === undefined ? undefined : required("tanggal");
  if (dateValue && Number.isNaN(Date.parse(dateValue))) {
    throw new ApiError("VALIDATION_ERROR", "Field tanggal harus berupa tanggal valid.", 400);
  }
  const optionalNumber = (field: string) =>
    input[field] === undefined || input[field] === null ? null : nonNegativeNumber(input, field, false) ?? null;
  // The form sends an empty string for this optional, non-nullable column.
  const rekomendasi = optionalString(input, "rekomendasi") ?? "";
  if (partial) {
    const result: Record<string, unknown> = {};
    for (const field of [
      "kodeSurvey", "tanggal", "surveyor", "namaKegiatan", "kategori", "kecamatan",
      "desaKelurahan", "detailLokasi", "koordinat", "satuan", "tipeKonstruksi",
      "kontakPendamping", "fotoUrl", "uraianTemuan",
    ]) {
      if (input[field] !== undefined) result[field] = field === "koordinat" || field === "satuan" ? optionalString(input, field) : required(field);
    }
    if (input.rekomendasi !== undefined) result.rekomendasi = rekomendasi;
    for (const field of ["surveyorId", "programId", "panjang", "lebar", "tinggi", "luasVolume", "estimasiBiaya"]) {
      if (input[field] !== undefined) result[field] = field.endsWith("Id") ? optionalNumber(field) : optionalNumber(field);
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
    if (input.foto !== undefined) result.foto = input.foto;
    if (Object.keys(result).length === 0) throw new ApiError("VALIDATION_ERROR", "Tidak ada data yang diubah.", 400);
    return result as SurveyInput;
  }
  return {
    id: optionalString(input, "id"),
    kodeSurvey: (input.kodeSurvey as string)?.trim() ? (input.kodeSurvey as string).trim() : "",
    tanggal: dateValue as string,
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
    foto: input.foto === undefined ? false : input.foto === true,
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
