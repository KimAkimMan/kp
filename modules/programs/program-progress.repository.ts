import { prisma } from "@/lib/prisma";
import { ApiError } from "@/lib/http/api-error";
import { publicUserSelect } from "@/modules/auth/auth.repository";

export const programProgressRepository = {
  async list(programId: number) {
    const program = await prisma.program.findFirst({
      where: { id: programId, deletedAt: null },
      select: { id: true },
    });
    if (!program) throw new ApiError("PROGRAM_NOT_FOUND", "Program tidak ditemukan.", 404);

    return prisma.programProgress.findMany({
      where: { programId },
      include: {
        reportedBy: { select: { id: true, nama: true, role: true } },
        verifiedBy: { select: { id: true, nama: true, role: true } },
      },
      orderBy: { tanggal: "desc" },
    });
  },

  async findById(id: number) {
    const progress = await prisma.programProgress.findUnique({
      where: { id },
      include: {
        reportedBy: { select: { id: true, nama: true, role: true } },
        verifiedBy: { select: { id: true, nama: true, role: true } },
        program: { select: { operatorPengelolaId: true } },
      },
    });
    if (!progress) throw new ApiError("PROGRESS_NOT_FOUND", "Progress tidak ditemukan.", 404);
    return progress;
  },

  async updatePhoto(progressId: number, storageKey: string, originalName: string | null, operatorId?: number) {
    const progress = await this.findById(progressId);
    // Hanya operator yang mengelola program (atau admin) yang dapat update foto.
    if (operatorId !== undefined && progress.program.operatorPengelolaId !== operatorId) {
      throw new ApiError("FORBIDDEN", "Anda tidak dapat mengubah foto progres program operator lain.", 403);
    }
    return prisma.programProgress.update({
      where: { id: progressId },
      data: { storageKey, originalName },
    });
  },

  async findPhotoByProgressId(progressId: number) {
    return prisma.programProgress.findFirst({
      where: { id: progressId, storageKey: { not: null } },
      select: {
        id: true,
        storageKey: true,
        originalName: true,
        tahap: true,
        tanggal: true,
      },
    });
  },
};