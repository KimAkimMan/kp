import { prisma } from "@/lib/prisma";
import type { SurveyInput } from "./survey.types";
import { publicUserSelect } from "../auth/auth.repository";
import { canReviewSurvey } from "./survey-workflow";

export type SurveyListFilters = {
  search?: string;
  status?: SurveyInput["status"];
  kecamatan?: string;
  surveyorId?: number;
  pagination?: { skip: number; pageSize: number };
};

// Reads and writes return the same associations so either response can refresh a row.
export const surveyInclude = {
  program: true,
  surveyorUser: { select: publicUserSelect },
  programLinks: { select: { programId: true, relationType: true } },
  _count: { select: { photos: true } },
} as const;

// Legacy rows may have foto=true even if the original upload failed.
export function withSurveyEvidence<T extends { fotoUrl: string | null; _count: { photos: number } }>(row: T) {
  const { _count, ...survey } = row;
  return { ...survey, foto: Boolean(survey.fotoUrl || _count?.photos) };
}

export const surveyRepository = {
  async findMany(filters: SurveyListFilters = {}) {
    const where: Record<string, unknown> = { deletedAt: null };
    if (filters.surveyorId !== undefined) where.surveyorId = filters.surveyorId;
    if (filters.status !== undefined) where.status = filters.status;
    if (filters.kecamatan !== undefined) where.kecamatan = filters.kecamatan;
    if (filters.search !== undefined) {
      const search = filters.search;
      where.AND = [
        {
          OR: [
            { kodeSurvey: { contains: search } },
            { namaKegiatan: { contains: search } },
            { surveyor: { contains: search } },
            { kecamatan: { contains: search } },
            { desaKelurahan: { contains: search } },
          ],
        },
      ];
    }
    const [items, total] = await Promise.all([
      prisma.fieldSurvey.findMany({
        where,
        include: surveyInclude,
        // A draft completed today can have been created long before newer surveys.
        orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
        ...(filters.pagination === undefined
          ? {}
          : { skip: filters.pagination.skip, take: filters.pagination.pageSize }),
      }),
      prisma.fieldSurvey.count({ where }),
    ]);
    return { items: items.map(withSurveyEvidence), total };
  },

  async findById(id: string) {
    const row = await prisma.fieldSurvey.findFirst({
      where: { id, deletedAt: null },
      include: surveyInclude,
    });
    return row && withSurveyEvidence(row);
  },

  async create(input: SurveyInput, id: string) {
    const row = await prisma.fieldSurvey.create({
      data: {
        id,
        kodeSurvey: input.kodeSurvey,
        tanggal: new Date(input.tanggal),
        surveyor: input.surveyor,
        surveyorId: input.surveyorId ?? null,
        programId: input.programId ?? null,
        namaKegiatan: input.namaKegiatan,
        kategori: input.kategori,
        kecamatan: input.kecamatan,
        desaKelurahan: input.desaKelurahan,
        detailLokasi: input.detailLokasi,
        koordinat: input.koordinat ?? null,
        kondisi: input.kondisi,
        panjang: input.panjang ?? null,
        lebar: input.lebar ?? null,
        tinggi: input.tinggi ?? null,
        luasVolume: input.luasVolume ?? null,
        satuan: input.satuan ?? null,
        tipeKonstruksi: input.tipeKonstruksi ?? null,
        estimasiBiaya: input.estimasiBiaya ?? null,
        tingkatUrgensi: input.tingkatUrgensi,
        uraianTemuan: input.uraianTemuan,
        rekomendasi: input.rekomendasi,
        kontakPendamping: input.kontakPendamping ?? null,
        foto: Boolean(input.fotoUrl),
        fotoUrl: input.fotoUrl ?? null,
        status: input.status,
        submittedAt: canReviewSurvey(input.status) ? new Date() : null,
      },
      include: surveyInclude,
    });
    return withSurveyEvidence(row);
  },

  delete(id: string) {
    return prisma.fieldSurvey.update({
      where: { id },
      data: { deletedAt: new Date() },
      select: { id: true, deletedAt: true },
    });
  },
};
