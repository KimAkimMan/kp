import { Prisma } from "@/generated/prisma/client";
import { ApiError } from "@/lib/http/api-error";
import { presignDownload } from "@/modules/storage/direct-upload.service";
import { programRepository } from "./program.repository";

/** Batas jumlah kegiatan yang ditampilkan di daftar publik. */
export const PUBLIC_LIST_LIMIT = 6;

type PublicRow = Awaited<ReturnType<typeof programRepository.findPublicEligible>>[number];

export type PublicProgramDto = {
  id: number;
  kode: string;
  nama: string;
  kategori: string;
  lokasi: string;
  kecamatan: string | null;
  desaKelurahan: string | null;
  detailLokasi: string | null;
  status: PublicRow["status"];
  satuan: string;
  target: number;
  realisasi: number;
  pagu: number;
  penggunaan: number;
  periode: string | null;
  operatorPengelola: string | null;
  /** URL foto sampul (foto terbaru) yang dilayani lewat /api/public/photos/[ref]. */
  fotoSampulUrl: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export type PublicPhotoDto = {
  id: string;
  imageUrl: string;
  caption: string | null;
  createdAt: string;
  program: {
    id: number;
    kode: string;
    nama: string;
    kategori: string;
    lokasi: string;
    status: string;
  } | null;
};

export type PublicFilters = { tahun?: string; kategori?: string };

const num = (v: Prisma.Decimal | number | null | undefined) => Number(v ?? 0);

/** Tahun diambil dari periode, lalu dari kode (sama dengan logika landing). */
function yearOf(row: PublicRow): string | null {
  const fromPeriode = row.periode?.match(/\b(20\d{2})\b/)?.[1];
  if (fromPeriode) return fromPeriode;
  return row.kode.match(/\b(20\d{2})\b/)?.[1] ?? null;
}

function toDto(row: PublicRow, fotoSampulUrl: string | null): PublicProgramDto {
  return {
    id: row.id,
    kode: row.kode,
    nama: row.nama,
    kategori: row.kategori,
    lokasi: row.lokasi,
    kecamatan: row.kecamatan,
    desaKelurahan: row.desaKelurahan,
    detailLokasi: row.detailLokasi,
    status: row.status,
    satuan: row.satuan,
    target: num(row.target),
    realisasi: num(row.realisasi),
    pagu: num(row.pagu),
    penggunaan: num(row.penggunaan),
    periode: row.periode,
    operatorPengelola: row.operator?.nama ?? null,
    fotoSampulUrl,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function applyFilters(rows: PublicRow[], filters: PublicFilters) {
  return rows.filter((row) => {
    if (filters.tahun && yearOf(row) !== filters.tahun) return false;
    if (filters.kategori && row.kategori !== filters.kategori) return false;
    return true;
  });
}

/** Sumber foto publik yang masih menyimpan storageKey; tidak pernah dikirim ke klien. */
type PhotoSource = {
  id: string;
  storageKey: string;
  originalName: string;
  mimeType: string;
  caption: string | null;
  createdAt: Date;
  program: PublicPhotoDto["program"];
};

/**
 * Gabungan foto survei lapangan dan foto progres yang sudah diverifikasi,
 * diurutkan dari yang terbaru. Hanya program yang lolos aturan publik.
 */
async function collectPhotos(): Promise<PhotoSource[]> {
  const [surveyPhotos, progressRows] = await Promise.all([
    programRepository.findDocumentationPhotos(),
    programRepository.findVerifiedProgressPhotos(),
  ]);

  const fromSurvey: PhotoSource[] = surveyPhotos.map((p) => ({
    id: `survey-${p.id}`,
    storageKey: p.storageKey,
    originalName: p.originalName,
    mimeType: p.mimeType,
    caption: p.caption ?? null,
    createdAt: p.createdAt,
    program: p.program ?? null,
  }));

  // Satu baris progres bisa menyimpan beberapa key yang dipisah koma.
  const fromProgress: PhotoSource[] = progressRows.flatMap((row) => {
    const keys = (row.storageKey ?? "").split(",").filter(Boolean);
    const names = (row.originalName ?? "").split(",");
    return keys.map((key, idx) => ({
      id: `progress-${row.id}-${idx}`,
      storageKey: key,
      originalName: names[idx]?.trim() || `foto-progres-${idx + 1}.jpg`,
      mimeType: "image/jpeg",
      caption: row.keterangan?.trim() || null,
      createdAt: row.verifiedAt ?? row.createdAt,
      program: row.program,
    }));
  });

  return [...fromSurvey, ...fromProgress].sort(
    (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
  );
}

function toPhotoDto(photo: PhotoSource): PublicPhotoDto {
  return {
    id: photo.id,
    imageUrl: `/api/public/photos/${photo.id}`,
    caption: photo.caption,
    createdAt: photo.createdAt.toISOString(),
    program: photo.program,
  };
}

export const programPublicService = {
  /** Daftar kegiatan terbaru, dibatasi PUBLIC_LIST_LIMIT, lengkap dengan foto sampul. */
  async list(filters: PublicFilters, page: number, pageSize: number) {
    const size = Math.min(pageSize, PUBLIC_LIST_LIMIT);
    const rows = applyFilters(await programRepository.findPublicEligible(), filters)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    const total = rows.length;
    const pageRows = rows.slice((page - 1) * size, page * size);

    // Foto sampul = foto terbaru per program (collectPhotos sudah terurut terbaru).
    const covers = new Map<number, string>();
    if (pageRows.length > 0) {
      for (const photo of await collectPhotos()) {
        const programId = photo.program?.id;
        if (programId !== undefined && !covers.has(programId)) {
          covers.set(programId, `/api/public/photos/${photo.id}`);
        }
      }
    }

    const data = pageRows.map((row) => toDto(row, covers.get(row.id) ?? null));
    return { data, meta: { page, pageSize: size, total, totalPages: Math.ceil(total / size) } };
  },

  /** Ringkasan untuk kartu statistik dan opsi filter. */
  async summary(filters: PublicFilters) {
    const all = await programRepository.findPublicEligible();
    const rows = applyFilters(all, filters);
    const years = new Set<string>();
    all.forEach((r) => {
      const y = yearOf(r);
      if (y) years.add(y);
    });
    const categories = Array.from(new Set(all.map((r) => r.kategori))).sort();
    return {
      total: rows.length,
      activeCount: rows.filter((r) => r.status === "SEDANG_DIKERJAKAN").length,
      doneCount: rows.filter((r) => r.status === "SELESAI_DIKERJAKAN").length,
      totalPagu: rows.reduce((s, r) => s + num(r.pagu), 0),
      totalPenggunaan: rows.reduce((s, r) => s + num(r.penggunaan), 0),
      paguBelumDitetapkan: rows.length > 0 && rows.every((r) => num(r.pagu) <= 0),
      years: Array.from(years).sort((a, b) => b.localeCompare(a)),
      categories,
    };
  },

  /** Baris capaian minimal (tanpa nama, biaya, atau kontrak) untuk grafik kinerja. */
  async achievements() {
    const rows = await programRepository.findPublicEligible();
    return rows.map((r) => ({
      kategori: r.kategori,
      satuan: r.satuan,
      periode: r.periode ?? "",
      target: num(r.target),
      realisasi: num(r.realisasi),
    }));
  },

  /** Dokumentasi foto publik, terbaru di atas. Tanpa storageKey atau ID internal. */
  async photos() {
    return (await collectPhotos()).map(toPhotoDto);
  },

  /**
   * Membuat URL presigned R2 untuk satu foto publik. Ref hanya diterima
   * jika cocok dengan foto yang memang lolos aturan publik.
   */
  async resolvePhotoUrl(ref: string): Promise<string> {
    const photo = (await collectPhotos()).find((p) => p.id === ref);
    if (!photo) {
      throw new ApiError("NOT_FOUND", "Foto tidak ditemukan.", 404);
    }
    const { downloadUrl } = await presignDownload(photo.storageKey, photo.originalName, photo.mimeType);
    return downloadUrl;
  },
};
