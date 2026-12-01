import { prisma } from "@/lib/prisma";
import { ProgramAssignmentStatus } from "@/generated/prisma/client";
import { ApiError } from "@/lib/http/api-error";
import { publicUserSelect } from "../auth/auth.repository";

export type ProgramAssignmentInput = {
  operatorId: number;
  assignedById?: number;
  notes?: string;
};

export type ProgramAssignmentUpdateInput = {
  status?: ProgramAssignmentStatus;
  acceptedAt?: Date | null;
  releasedAt?: Date | null;
  notes?: string;
};

export const programAssignmentRepository = {
  async findProgramOwner(programId: number) {
    return prisma.program.findFirst({
      where: { id: programId, deletedAt: null },
      select: { id: true, operatorPengelolaId: true },
    });
  },

  async list(programId: number) {
    return prisma.programAssignment.findMany({
      where: { programId },
      include: {
        operator: { select: { id: true, nama: true, email: true, role: true } },
        assignedBy: { select: { id: true, nama: true, role: true } },
      },
      orderBy: { assignedAt: "desc" },
    });
  },

  async findById(id: number) {
    const assignment = await prisma.programAssignment.findUnique({
      where: { id },
      include: {
        operator: { select: { id: true, nama: true, email: true, role: true } },
        assignedBy: { select: { id: true, nama: true, role: true } },
      },
    });
    if (!assignment) throw new ApiError("ASSIGNMENT_NOT_FOUND", "Assignment tidak ditemukan.", 404);
    return assignment;
  },

  async create(programId: number, input: ProgramAssignmentInput) {
    const program = await prisma.program.findFirst({
      where: { id: programId, deletedAt: null },
    });
    if (!program) throw new ApiError("PROGRAM_NOT_FOUND", "Program tidak ditemukan.", 404);

    // Validasi target user adalah Operator aktif
    const operator = await prisma.user.findFirst({
      where: { id: input.operatorId, role: "OPERATOR", isActive: true, deletedAt: null },
      select: publicUserSelect,
    });
    if (!operator) {
      throw new ApiError("OPERATOR_NOT_FOUND", "Operator tidak ditemukan atau tidak aktif.", 404);
    }

    // Cek apakah operator sudah memiliki assignment aktif
    const existing = await prisma.programAssignment.findFirst({
      where: {
        programId,
        operatorId: input.operatorId,
        status: { in: ["DITUGASKAN", "DITERIMA"] },
      },
    });
    if (existing) {
      throw new ApiError(
        "OPERATOR_ALREADY_ASSIGNED",
        "Operator sudah ditugaskan untuk program ini.",
        409,
      );
    }

    return prisma.$transaction(async (tx) => {
      const assignment = await tx.programAssignment.create({
        data: {
          programId,
          operatorId: input.operatorId,
          assignedById: input.assignedById,
          status: ProgramAssignmentStatus.DITUGASKAN,
          notes: input.notes ?? null,
          assignedAt: new Date(),
        },
        include: {
          operator: { select: publicUserSelect },
          assignedBy: { select: publicUserSelect },
        },
      });

      // Sinkronkan operatorPengelolaId ke Program saat ditugaskan
      await tx.program.update({
        where: { id: programId },
        data: {
          operatorPengelolaId: input.operatorId,
          operatorPengelola: operator.nama,
        },
      });

      await tx.auditLog.create({
        data: {
          userId: input.assignedById ?? 0,
          action: "CREATE",
          entity: "ProgramAssignment",
          entityId: String(assignment.id),
          details: { programId, operatorId: input.operatorId },
        },
      });

      return assignment;
    });
  },

  async update(id: number, input: ProgramAssignmentUpdateInput, programId?: number) {
    const assignment = await this.findById(id);
    if (programId !== undefined && assignment.programId !== programId) {
      throw new ApiError("ASSIGNMENT_NOT_FOUND", "Assignment tidak milik program ini.", 404);
    }
    return prisma.programAssignment.update({
      where: { id },
      data: {
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.acceptedAt !== undefined ? { acceptedAt: input.acceptedAt } : {}),
        ...(input.releasedAt !== undefined ? { releasedAt: input.releasedAt } : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
      },
      include: {
        operator: { select: publicUserSelect },
        assignedBy: { select: publicUserSelect },
      },
    });
  },

  async delete(id: number, actorId: number, programId?: number) {
    const existing = await this.findById(id);
    if (programId !== undefined && existing.programId !== programId) {
      throw new ApiError("ASSIGNMENT_NOT_FOUND", "Assignment tidak milik program ini.", 404);
    }
    return prisma.$transaction(async (tx) => {
      // Serialisasi penghapusan penugasan pada program yang sama.
      await tx.$queryRawUnsafe(`SELECT id FROM Program WHERE id = ? FOR UPDATE`, existing.programId);
      const assignment = await tx.programAssignment.findUnique({ where: { id } });
      if (!assignment || assignment.programId !== existing.programId) {
        throw new ApiError("ASSIGNMENT_NOT_FOUND", "Assignment tidak ditemukan.", 404);
      }
      const program = await tx.program.findFirst({ where: { id: assignment.programId, deletedAt: null } });
      if (program && program.operatorPengelolaId === assignment.operatorId) {
        // Ikuti kebijakan release: pindahkan ke assignment aktif lain, atau kosongkan.
        const otherActiveAssignment = await tx.programAssignment.findFirst({
          where: {
            programId: assignment.programId,
            id: { not: id },
            status: { in: [ProgramAssignmentStatus.DITUGASKAN, ProgramAssignmentStatus.DITERIMA] },
          },
          include: { operator: { select: { nama: true } } },
        });
        await tx.program.update({
          where: { id: assignment.programId },
          data: {
            operatorPengelolaId: otherActiveAssignment?.operatorId ?? null,
            operatorPengelola: otherActiveAssignment?.operator.nama ?? null,
          },
        });
      }
      await tx.auditLog.create({
        data: {
          userId: actorId,
          action: "DELETE",
          entity: "ProgramAssignment",
          entityId: String(id),
          details: { programId: assignment.programId, operatorId: assignment.operatorId },
        },
      });
      return tx.programAssignment.delete({ where: { id } });
    });
  },

  async accept(assignmentId: number, operatorId: number) {
    const assignment = await this.findById(assignmentId);
    if (assignment.operatorId !== operatorId) {
      throw new ApiError("FORBIDDEN", "Anda bukan operator yang ditugaskan.", 403);
    }
    if (assignment.status !== ProgramAssignmentStatus.DITUGASKAN) {
      throw new ApiError(
        "INVALID_ASSIGNMENT_STATUS",
        "Assignment tidak dalam status ditugaskan.",
        409,
      );
    }
    return prisma.$transaction(async (tx) => {
      const transition = await tx.programAssignment.updateMany({
        where: { id: assignmentId, operatorId, status: ProgramAssignmentStatus.DITUGASKAN },
        data: {
          status: ProgramAssignmentStatus.DITERIMA,
          acceptedAt: new Date(),
        },
      });
      if (transition.count !== 1) {
        throw new ApiError("INVALID_ASSIGNMENT_STATUS", "Assignment sudah diproses sebelumnya.", 409);
      }
      const updated = await tx.programAssignment.findUniqueOrThrow({
        where: { id: assignmentId },
        include: {
          operator: { select: publicUserSelect },
          assignedBy: { select: publicUserSelect },
        },
      });

      await tx.auditLog.create({
        data: {
          userId: operatorId,
          action: "ACCEPT",
          entity: "ProgramAssignment",
          entityId: String(assignmentId),
          details: { programId: assignment.programId, operatorId: assignment.operatorId },
        },
      });

      return updated;
    });
  },

  async release(assignmentId: number, operatorId: number, isAdmin: boolean, programId?: number) {
    const assignment = await this.findById(assignmentId);
    if (programId !== undefined && assignment.programId !== programId) {
      throw new ApiError("ASSIGNMENT_NOT_FOUND", "Assignment tidak milik program ini.", 404);
    }
    if (!isAdmin && assignment.operatorId !== operatorId) {
      throw new ApiError("FORBIDDEN", "Anda bukan operator yang ditugaskan.", 403);
    }
    return prisma.$transaction(async (tx) => {
      if (assignment.status === ProgramAssignmentStatus.DILEPAS) {
        throw new ApiError("INVALID_ASSIGNMENT_STATUS", "Assignment sudah dilepas sebelumnya.", 409);
      }
      const transition = await tx.programAssignment.updateMany({
        where: {
          id: assignmentId,
          status: { not: ProgramAssignmentStatus.DILEPAS },
        },
        data: {
          status: ProgramAssignmentStatus.DILEPAS,
          releasedAt: new Date(),
        },
      });
      if (transition.count !== 1) {
        throw new ApiError("INVALID_ASSIGNMENT_STATUS", "Assignment sudah diproses sebelumnya.", 409);
      }
      const updated = await tx.programAssignment.findUniqueOrThrow({
        where: { id: assignmentId },
        include: {
          operator: { select: publicUserSelect },
          assignedBy: { select: publicUserSelect },
        },
      });

      // Kosongkan operatorPengelolaId pada Program HANYA jika tidak ada assignment aktif lain
      const program = await tx.program.findFirst({ where: { id: assignment.programId, deletedAt: null } });
      if (program && program.operatorPengelolaId === assignment.operatorId) {
        // Cek apakah ada assignment DITUGASKAN/DITERIMA lain untuk program ini
        const otherActiveAssignment = await tx.programAssignment.findFirst({
          where: {
            programId: assignment.programId,
            id: { not: assignmentId },
            status: { in: [ProgramAssignmentStatus.DITUGASKAN, ProgramAssignmentStatus.DITERIMA] },
          },
          include: { operator: { select: { nama: true } } },
        });

        if (!otherActiveAssignment) {
          // Tidak ada assignment lain -> clear operator
          await tx.program.update({
            where: { id: assignment.programId },
            data: { operatorPengelolaId: null, operatorPengelola: null },
          });
        } else {
          // Ada assignment lain -> pindahkan operatorPengelolaId ke operator assignment aktif lain
          await tx.program.update({
            where: { id: assignment.programId },
            data: {
              operatorPengelolaId: otherActiveAssignment.operatorId,
              operatorPengelola: otherActiveAssignment.operator.nama,
            },
          });
        }
      }

      await tx.auditLog.create({
        data: {
          userId: operatorId,
          action: "RELEASE",
          entity: "ProgramAssignment",
          entityId: String(assignmentId),
          details: { programId: assignment.programId, operatorId: assignment.operatorId },
        },
      });

      return updated;
    });
  },
};