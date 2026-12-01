import { surveyPhotoRepository } from "./survey-photo.repository";
import { surveyRepository } from "./survey.repository";
import { ApiError } from "@/lib/http/api-error";
import { validateFileUpload } from "@/lib/storage";
import type { SurveyPhotoInput } from "./survey-photo.repository";
import type { AuthenticatedUser } from "@/modules/auth/auth.types";
import { completeDirectUpload, presignDirectUpload, presignDownload, type DirectUploadInput } from "@/modules/storage/direct-upload.service";

export const surveyPhotoService = {
  async assertCanManage(surveyId: string, user: AuthenticatedUser) {
    const survey = await surveyPhotoRepository.assertSurvey(surveyId);
    if (user.role === "OPERATOR" && survey.surveyorId !== user.id) {
      throw new ApiError("FORBIDDEN", "Anda tidak dapat mengelola foto survey operator lain.", 403);
    }
    return survey;
  },

  async list(surveyId: string, user: AuthenticatedUser) {
    if (user.role !== "ADMIN" && user.role !== "OPERATOR") {
      throw new ApiError("FORBIDDEN", "Hanya Admin dan Operator yang dapat melihat foto survey.", 403);
    }
    await this.assertCanManage(surveyId, user);
    return surveyPhotoRepository.list(surveyId);
  },

  async addPhoto(surveyId: string, input: Omit<SurveyPhotoInput, "surveyId">, user: AuthenticatedUser) {
    if (user.role !== "ADMIN" && user.role !== "OPERATOR") {
      throw new ApiError("FORBIDDEN", "Hanya Admin dan Operator yang dapat menambahkan foto.", 403);
    }
    await this.assertCanManage(surveyId, user);
    validateFileUpload(input.file);
    if (!Number.isSafeInteger(input.file.size) || input.file.size < 1) {
      throw new ApiError("VALIDATION_ERROR", "File foto tidak boleh kosong.", 400);
    }
    // Periksa header kecil sebelum repository membaca seluruh file atau menulis ke storage.
    const header = Buffer.from(await input.file.slice(0, 12).arrayBuffer());
    const matchesSignature = {
      "image/jpeg": header.length >= 3 && header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff,
      "image/png": header.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
      "image/gif": ["GIF87a", "GIF89a"].includes(header.subarray(0, 6).toString("latin1")),
      "image/webp": header.length >= 12 && header.subarray(0, 4).toString("latin1") === "RIFF"
        && header.subarray(8, 12).toString("latin1") === "WEBP",
    }[input.file.type];
    if (!matchesSignature) {
      throw new ApiError("INVALID_FILE_TYPE", "Isi file tidak sesuai dengan tipe foto.", 400);
    }
    return surveyPhotoRepository.addPhoto({
      surveyId,
      ...input,
      uploadedById: user.id,
    });
  },

  async presignDirect(surveyId: string, input: DirectUploadInput, user: AuthenticatedUser) {
    if (user.role !== "ADMIN" && user.role !== "OPERATOR") {
      throw new ApiError("FORBIDDEN", "Hanya Admin dan Operator yang dapat menambahkan foto.", 403);
    }
    await this.assertCanManage(surveyId, user);
    return presignDirectUpload(`surveys/${surveyId}/photos`, input, "image");
  },

  async completeDirect(
    surveyId: string,
    input: DirectUploadInput & { storageKey: string; caption?: string | null; latitude?: number | null; longitude?: number | null },
    user: AuthenticatedUser,
  ) {
    if (user.role !== "ADMIN" && user.role !== "OPERATOR") {
      throw new ApiError("FORBIDDEN", "Hanya Admin dan Operator yang dapat menambahkan foto.", 403);
    }
    await this.assertCanManage(surveyId, user);
    await completeDirectUpload(`surveys/${surveyId}/photos`, input, "image");
    return surveyPhotoRepository.addDirectPhoto({ surveyId, ...input, uploadedById: user.id });
  },

  async download(id: string, user: AuthenticatedUser) {
    if (user.role !== "ADMIN" && user.role !== "OPERATOR") {
      throw new ApiError("FORBIDDEN", "Hanya Admin dan Operator yang dapat melihat foto survey.", 403);
    }
    const photo = await surveyPhotoRepository.findById(id);
    if (user.role === "OPERATOR") {
      const survey = await surveyRepository.findById(photo.surveyId);
      if (!survey || survey.surveyorId !== user.id) {
        throw new ApiError("FORBIDDEN", "Anda tidak dapat melihat foto survey operator lain.", 403);
      }
    }
    return { photo, ...(await presignDownload(photo.storageKey, photo.originalName, photo.mimeType)) }
  },

  async deletePhoto(id: string, user: AuthenticatedUser) {
    const photo = await surveyPhotoRepository.findById(id);
    if (user.role === "OPERATOR") {
      const survey = await surveyRepository.findById(photo.surveyId);
      if (!survey || survey.surveyorId !== user.id) {
        throw new ApiError("FORBIDDEN", "Anda tidak dapat menghapus foto survey operator lain.", 403);
      }
    }
    if (user.role !== "ADMIN" && photo.uploadedById !== user.id) {
      throw new ApiError("FORBIDDEN", "Hanya Admin atau pemilik foto yang dapat menghapus.", 403);
    }
    return surveyPhotoRepository.deletePhoto(id, user.id);
  },
};
