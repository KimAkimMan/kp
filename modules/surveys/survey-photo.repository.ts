import { prisma } from "@/lib/prisma";
import { ApiError } from "@/lib/http/api-error";
import { getStorage } from "@/lib/storage";
import type { Prisma } from "@/generated/prisma/client";
import { nextSurveyVersion } from "./survey-workflow";

export type SurveyPhotoInput = {
  surveyId: string;
  uploadedById?: number;
  caption?: string;
  latitude?: number;
  longitude?: number;
  file: File;
};

async function lockSurvey(tx: Prisma.TransactionClient, surveyId: string) {
  await tx.$queryRawUnsafe("SELECT id FROM FieldSurvey WHERE id = ? FOR UPDATE", surveyId);
  const survey = await tx.fieldSurvey.findFirst({
    where: { id: surveyId, deletedAt: null },
    select: { fotoUrl: true, status: true, updatedAt: true },
  });
  if (!survey) throw new ApiError("SURVEY_NOT_FOUND", "Survey tidak ditemukan.", 404);
  if (survey.status === "DIVERIFIKASI" || survey.status === "DIKONVERSI") {
    throw new ApiError("SURVEY_LOCKED", "Bukti survey yang telah diverifikasi tidak dapat diubah.", 409);
  }
  return survey;
}

async function savePhoto(data: Prisma.SurveyPhotoUncheckedCreateInput) {
  return prisma.$transaction(async (tx) => {
    const survey = await lockSurvey(tx, data.surveyId);
    const include = { uploadedBy: { select: { id: true, nama: true } } } as const;
    // Reuse the completed PUT when the client did not receive its response.
    const existing = await tx.surveyPhoto.findFirst({
      where: { surveyId: data.surveyId, storageKey: data.storageKey, uploadedById: data.uploadedById },
      include,
    });
    if (existing) return existing;
    const photo = await tx.surveyPhoto.create({ data, include });
    await tx.fieldSurvey.update({
      where: { id: data.surveyId },
      data: { foto: true, updatedAt: nextSurveyVersion(survey.updatedAt) },
    });
    return photo;
  });
}

export const surveyPhotoRepository = {
  async assertSurvey(surveyId: string) {
    const survey = await prisma.fieldSurvey.findFirst({
      where: { id: surveyId, deletedAt: null },
      select: { id: true, surveyorId: true },
    });
    if (!survey) throw new ApiError("SURVEY_NOT_FOUND", "Survey tidak ditemukan.", 404);
    return survey;
  },

  async list(surveyId: string) {
    const survey = await prisma.fieldSurvey.findFirst({
      where: { id: surveyId, deletedAt: null },
      select: { id: true },
    });
    if (!survey) throw new ApiError("SURVEY_NOT_FOUND", "Survey tidak ditemukan.", 404);

    return prisma.surveyPhoto.findMany({
      where: { surveyId },
      include: {
        uploadedBy: { select: { id: true, nama: true } },
      },
      orderBy: { createdAt: "desc" },
    });
  },

  async findById(id: string) {
    const photo = await prisma.surveyPhoto.findUnique({
      where: { id },
      include: {
        uploadedBy: { select: { id: true, nama: true } },
      },
    });
    if (!photo) throw new ApiError("PHOTO_NOT_FOUND", "Foto tidak ditemukan.", 404);
    return photo;
  },

  async addPhoto(input: SurveyPhotoInput) {
    const survey = await prisma.fieldSurvey.findFirst({
      where: { id: input.surveyId, deletedAt: null },
    });
    if (!survey) throw new ApiError("SURVEY_NOT_FOUND", "Survey tidak ditemukan.", 404);

    const storage = getStorage();
    const storageKey = `surveys/${input.surveyId}/photos/${Date.now()}_${input.file.name.replace(/[^a-zA-Z0-9.-]/g, "_")}`;
    const arrayBuffer = await input.file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    await storage.upload({
      key: storageKey,
      contentType: input.file.type,
      body: buffer,
      metadata: {
        originalName: input.file.name,
        surveyId: input.surveyId,
        uploadedAt: new Date().toISOString(),
      },
    });

    return savePhoto({
      surveyId: input.surveyId, storageKey, originalName: input.file.name, mimeType: input.file.type,
      fileSize: input.file.size, caption: input.caption ?? null, latitude: input.latitude ?? null,
      longitude: input.longitude ?? null, uploadedById: input.uploadedById ?? null,
    });
  },

  async addDirectPhoto(input: {
    surveyId: string;
    storageKey: string;
    originalName: string;
    mimeType: string;
    fileSize: number;
    uploadedById: number;
    caption?: string | null;
    latitude?: number | null;
    longitude?: number | null;
  }) {
    return savePhoto({
      surveyId: input.surveyId, storageKey: input.storageKey, originalName: input.originalName,
      mimeType: input.mimeType, fileSize: input.fileSize, uploadedById: input.uploadedById,
      caption: input.caption ?? null, latitude: input.latitude ?? null, longitude: input.longitude ?? null,
    });
  },

  async deletePhoto(id: string, userId?: number) {
    const photo = await this.findById(id);
    const deleted = await prisma.$transaction(async (tx) => {
      const survey = await lockSurvey(tx, photo.surveyId);
      if (userId !== undefined) {
        await tx.auditLog.create({
          data: {
            userId, action: "DELETE", entity: "SurveyPhoto", entityId: id,
            details: { storageKey: photo.storageKey, originalName: photo.originalName, surveyId: photo.surveyId },
          },
        });
      }
      const removed = await tx.surveyPhoto.delete({ where: { id } });
      const remaining = await tx.surveyPhoto.count({ where: { surveyId: photo.surveyId } });
      await tx.fieldSurvey.update({
        where: { id: photo.surveyId },
        data: { foto: Boolean(survey.fotoUrl || remaining), updatedAt: nextSurveyVersion(survey.updatedAt) },
      });
      return removed;
    });
    try {
      await getStorage().delete(photo.storageKey);
    } catch {
      // Metadata and audit are already committed. A storage cleanup can be retried separately.
    }
    return deleted;
  },
};
