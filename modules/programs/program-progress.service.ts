import { programProgressRepository } from "./program-progress.repository";
import { programRepository } from "./program.repository";
import { completeDirectUpload, presignDirectUpload, presignDownload, type DirectUploadInput } from "@/modules/storage/direct-upload.service";
import { ApiError } from "@/lib/http/api-error";
import type { AuthenticatedUser } from "@/modules/auth/auth.types";
import { prisma } from "@/lib/prisma";
import { assertLockedProgramEditor, lockProgram } from "./program-mutation.guard";

export const programProgressService = {
  async list(programId: number, user: AuthenticatedUser) {
    if (user.role !== "ADMIN" && user.role !== "OPERATOR") {
      throw new ApiError("FORBIDDEN", "Hanya Admin dan Operator yang dapat melihat progress.", 403);
    }
    // Operator hanya dapat melihat progress program yang dikelolanya.
    if (user.role === "OPERATOR") {
      const program = await programRepository.findById(programId);
      if (!program || program.operatorPengelolaId !== user.id) {
        throw new ApiError("FORBIDDEN", "Anda tidak dapat melihat progress program ini.", 403);
      }
    }
    return programProgressRepository.list(programId);
  },

  async presignDirect(
    progressId: number,
    input: DirectUploadInput,
    user: AuthenticatedUser,
  ) {
    if (user.role !== "ADMIN" && user.role !== "OPERATOR") {
      throw new ApiError("FORBIDDEN", "Hanya Admin dan Operator yang dapat mengunggah foto progres.", 403);
    }
    // progressId di sini sebenarnya programId (dari route /programs/[id]/progress).
    // Validasi program ada, bukan progress record (belum dibuat saat upload).
    const program = await programRepository.findById(progressId);
    if (!program) throw new ApiError("PROGRAM_NOT_FOUND", "Program tidak ditemukan.", 404);
    if (user.role === "OPERATOR" && program.operatorPengelolaId !== user.id) {
      throw new ApiError("FORBIDDEN", "Anda tidak dapat mengunggah foto progres program operator lain.", 403);
    }
    return presignDirectUpload(`progress/${progressId}/photos/${user.id}`, input, "image");
  },

  /** Hapus draft foto (status DRAFT) milik program ini, mis. saat submit gagal setelah upload. */
  async discardDrafts(programId: number, storageKeys: string[], user: AuthenticatedUser) {
    if (storageKeys.length === 0) return { deleted: 0 };
    return prisma.$transaction(async (tx) => {
      const current = await lockProgram(tx, programId);
      await assertLockedProgramEditor(tx, current, user.id);
      const result = await tx.programProgress.deleteMany({
        where: { programId, reportedById: user.id, status: "DRAFT", storageKey: { in: storageKeys } },
      });
      return { deleted: result.count };
    });
  },

  async completeDirect(
    programId: number,
    input: DirectUploadInput & { storageKey: string; caption?: string | null },
    user: AuthenticatedUser,
  ) {
    if (user.role !== "ADMIN" && user.role !== "OPERATOR") {
      throw new ApiError("FORBIDDEN", "Hanya Admin dan Operator yang dapat mengunggah foto progres.", 403);
    }
    // Validasi programId ada (progress record belum dibuat saat upload foto presigned)
    const program = await programRepository.findById(programId);
    if (!program) throw new ApiError("PROGRAM_NOT_FOUND", "Program tidak ditemukan.", 404);
    if (user.role === "OPERATOR" && program.operatorPengelolaId !== user.id) {
      throw new ApiError("FORBIDDEN", "Anda tidak dapat mengunggah foto progres program operator lain.", 403);
    }
    // Namespace uploader mencegah complete membuat bukti untuk key orang lain.
    await completeDirectUpload(`progress/${programId}/photos/${user.id}`, input, "image");
    return prisma.$transaction(async (tx) => {
      const current = await lockProgram(tx, programId);
      await assertLockedProgramEditor(tx, current, user.id);
      // addProgress dapat menggabungkan key menjadi CSV. Retry complete sesudah
      // promosi pun harus mengembalikan bukti yang sama, bukan membuat draft baru.
      const candidates = await tx.programProgress.findMany({
        where: { programId, storageKey: { contains: input.storageKey } },
        select: { storageKey: true, originalName: true, reportedById: true },
      });
      const existing = candidates.filter((row) => row.storageKey?.split(",").includes(input.storageKey));
      if (existing.length > 1 || existing.some((row) => row.reportedById !== user.id)) {
        throw new ApiError("UPLOAD_CONFLICT", "Foto sudah terkait laporan lain. Muat ulang data kegiatan.", 409);
      }
      if (existing.length === 1) {
        const row = existing[0];
        const index = row.storageKey!.split(",").indexOf(input.storageKey);
        return { storageKey: input.storageKey, originalName: row.originalName?.split(",")[index] ?? input.originalName };
      }
      await tx.programProgress.create({
        data: {
          programId,
          tanggal: new Date(),
          tahap: input.caption ?? "Upload foto progres",
          volume: 0,
          satuan: current.satuan ?? "Unit",
          persentase: null,
          keterangan: input.caption ?? "",
          reportedById: user.id,
          status: "DRAFT",
          storageKey: input.storageKey,
          originalName: input.originalName,
        },
      });
      return { storageKey: input.storageKey, originalName: input.originalName };
    });
  },

  async download(progressId: number, user: AuthenticatedUser) {
    if (user.role !== "ADMIN" && user.role !== "OPERATOR" && user.role !== "PIMPINAN") {
      throw new ApiError("FORBIDDEN", "Hanya Admin, Operator, dan Pimpinan yang dapat melihat foto progres.", 403);
    }
    const photo = await programProgressRepository.findPhotoByProgressId(progressId);
    if (!photo) throw new ApiError("PROGRESS_PHOTO_NOT_FOUND", "Foto progres tidak ditemukan.", 404);
    // Operator hanya boleh download foto program yang dia kelola
    if (user.role === "OPERATOR") {
      const progress = await programProgressRepository.findById(progressId);
      if (progress.program.operatorPengelolaId !== user.id) {
        throw new ApiError("FORBIDDEN", "Anda tidak dapat mengakses foto progres program ini.", 403);
      }
    }
    // storageKey dan originalName disimpan sebagai daftar koma-separated (bisa banyak foto)
    const keys = (photo.storageKey ?? "").split(",").filter(Boolean);
    const names = (photo.originalName ?? "").split(",").filter(Boolean);
    const downloads = await Promise.all(keys.map(async (key, idx) => {
      const originalName = names[idx] ?? `foto-progres-${idx + 1}.jpg`;
      return {
        storageKey: key,
        originalName,
        ...(await presignDownload(key, originalName, "image/jpeg")),
      };
    }));
    return { photo, downloads };
  },
};