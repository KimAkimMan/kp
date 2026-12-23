import { prisma } from "@/lib/prisma";
import { ApiError } from "@/lib/http/api-error";
import type { AuthenticatedUser } from "@/modules/auth/auth.types";
import { nextSurveyVersion } from "./survey-workflow";

export type SurveyProgramLinkInput = {
  programId: number;
  linkedById?: number;
  relationType?: string;
};

export const surveyProgramLinkRepository = {
  async list(surveyId: string, user: AuthenticatedUser) {
    return prisma.$transaction(async (tx) => {
      await tx.$queryRawUnsafe<Array<{ id: string }>>(
        `SELECT id FROM FieldSurvey WHERE id = ? FOR UPDATE`,
        surveyId,
      );
      const survey = await tx.fieldSurvey.findFirst({
        where: { id: surveyId, deletedAt: null },
      });
      if (!survey) throw new ApiError("SURVEY_NOT_FOUND", "Survey tidak ditemukan.", 404);
      if (user.role === "OPERATOR" && survey.surveyorId !== user.id) {
        throw new ApiError("FORBIDDEN", "Anda tidak dapat melihat link survey ini.", 403);
      }
      return tx.surveyProgramLink.findMany({
        where: { surveyId },
        include: {
          program: true,
          linkedBy: { select: { id: true, nama: true, role: true } },
        },
        orderBy: { linkedAt: "desc" },
      });
    });
  },


  async delete(linkId: string) {
    // Locate outside the transaction; authorization/evidence uses a fresh read
    // only after the same parent lock used by create and formal conversion.
    const located = await prisma.surveyProgramLink.findUnique({
      where: { id: linkId },
    });
    if (!located) throw new ApiError("LINK_NOT_FOUND", "Link tidak ditemukan.", 404);
    return prisma.$transaction(async (tx) => {
      await tx.$queryRawUnsafe(`SELECT id FROM FieldSurvey WHERE id = ? FOR UPDATE`, located.surveyId);
      const link = await tx.surveyProgramLink.findUnique({ where: { id: linkId } });
      if (!link || link.surveyId !== located.surveyId) throw new ApiError("LINK_NOT_FOUND", "Link tidak ditemukan.", 404);
      if (link.relationType === "CONVERTED_TO_PROGRAM") {
        throw new ApiError("SURVEY_LOCKED", "Riwayat relasi konversi formal tidak dapat dihapus.", 409);
      }
      const survey = await tx.fieldSurvey.findFirst({ where: { id: link.surveyId }, select: { updatedAt: true } });
      if (!survey) throw new ApiError("SURVEY_NOT_FOUND", "Survey tidak ditemukan.", 404);
      const deleted = await tx.surveyProgramLink.delete({ where: { id: linkId } });
      await tx.fieldSurvey.update({ where: { id: link.surveyId }, data: { updatedAt: nextSurveyVersion(survey.updatedAt) } });
      return deleted;
    });
  },
};

// Export untuk digunakan dengan surveyId yang benar
export const surveyProgramLinkRepositoryWithSurvey = {
  async list(surveyId: string, user: AuthenticatedUser) {
    return surveyProgramLinkRepository.list(surveyId, user);
  },

  async create(surveyId: string, input: SurveyProgramLinkInput, user: AuthenticatedUser) {
    if (input.relationType?.trim().toUpperCase() === "CONVERTED_TO_PROGRAM") {
      throw new ApiError("SURVEY_PROGRAM_RESERVED", "Relasi konversi hanya dibuat oleh aksi konversi formal.", 400);
    }
    return prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRawUnsafe<Array<{ id: string }>>(
        `SELECT id FROM FieldSurvey WHERE id = ? FOR UPDATE`,
        surveyId,
      );
      if (!locked || locked.length === 0) {
        throw new ApiError("SURVEY_NOT_FOUND", "Survey tidak ditemukan.", 404);
      }
      // Match survey reassignment and Program ownership writers. Acquire both
      // locks before any snapshot reads so a wait cannot leave stale ownership.
      await tx.$queryRawUnsafe(`SELECT id FROM Program WHERE id = ? FOR UPDATE`, input.programId);
      const survey = await tx.fieldSurvey.findFirst({ where: { id: surveyId, deletedAt: null } });
      if (!survey) throw new ApiError("SURVEY_NOT_FOUND", "Survey tidak ditemukan.", 404);
      if (user.role === "OPERATOR" && survey.surveyorId !== user.id) {
        throw new ApiError("FORBIDDEN", "Anda tidak dapat membuat link untuk survey ini.", 403);
      }
      const program = await tx.program.findFirst({
        where: { id: input.programId, deletedAt: null },
      });
      if (!program) throw new ApiError("PROGRAM_NOT_FOUND", "Program tidak ditemukan.", 404);
      if (user.role === "OPERATOR" && program.operatorPengelolaId !== user.id) {
        throw new ApiError("FORBIDDEN", "Anda tidak dapat mengaitkan survey dengan kegiatan operator lain.", 403);
      }
      const existing = await tx.surveyProgramLink.findFirst({
        where: { surveyId, programId: input.programId },
      });
      if (existing) {
        throw new ApiError("LINK_ALREADY_EXISTS", "Survey sudah terlink ke program ini.", 409);
      }
      const link = await tx.surveyProgramLink.create({
        data: {
          surveyId,
          programId: input.programId,
          linkedById: input.linkedById,
          relationType: input.relationType ?? "LINKED",
          linkedAt: new Date(),
        },
        include: {
          program: true,
          linkedBy: { select: { id: true, nama: true, role: true } },
        },
      });
      await tx.fieldSurvey.update({ where: { id: surveyId }, data: { updatedAt: nextSurveyVersion(survey.updatedAt) } });
      return link;
    });
  },

  async delete(linkId: string) {
    return surveyProgramLinkRepository.delete(linkId);
  },
};
