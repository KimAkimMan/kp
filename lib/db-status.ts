/**
 * Query mentah (`$queryRawUnsafe`) mengembalikan label kolom `@map` di database,
 * bukan nama enum Prisma. Modul ini menerjemahkan label tersebut ke nama enum
 * agar perbandingan status konsisten dengan hasil query Prisma biasa.
 */

export const SURVEY_STATUS_FROM_DB: Record<string, string> = {
  "Draft": "DRAFT",
  "Selesai Survey": "SELESAI_SURVEY",
  "Menunggu Verifikasi": "MENUNGGU_VERIFIKASI",
  "Perlu Revisi": "PERLU_REVISI",
  "Diverifikasi": "DIVERIFIKASI",
  "Dikonversi": "DIKONVERSI",
};

export const PROGRAM_STATUS_FROM_DB: Record<string, string> = {
  "Belum Dikerjakan": "BELUM_DIKERJAKAN",
  "Sedang Dikerjakan": "SEDANG_DIKERJAKAN",
  "Selesai Dikerjakan": "SELESAI_DIKERJAKAN",
};

/** Mengembalikan nama enum untuk label DB; nilai yang sudah berupa nama enum dikembalikan apa adanya. */
export function fromDbLabel(map: Record<string, string>, value: string): string {
  return map[value] ?? value;
}
