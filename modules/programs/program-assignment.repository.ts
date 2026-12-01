import { prisma } from "@/lib/prisma";
import { ProgramAssignmentStatus } from "@/generated/prisma/client";
import { ApiError } from "@/lib/http/api-error";
import { publicUserSelect } from "../auth/auth.repository";
import { lockProgram, requireActiveProgramActor, activeAssignmentStatuses } from "./program-mutation.guard";
import { assignProgramOwner, inspectActiveAssignments } from "./program-ownership";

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
    if (!input.assignedById) throw new ApiError("FORBIDDEN", "Pelaku penugasan wajib diketahui.", 403);
    return prisma.$transaction(async (tx) => {
      const program = await lockProgram(tx, programId);
      return assignProgramOwner(tx, program, input.operatorId, input.assignedById!, input.notes);
    });
  },

  async update(id: number, input: ProgramAssignmentUpdateInput, programId?: number, actorId?: number) {
    const located = await this.findById(id);
    if (programId !== undefined && located.programId !== programId) throw new ApiError("ASSIGNMENT_NOT_FOUND", "Penugasan bukan milik kegiatan ini.", 404);
    if (!actorId) throw new ApiError("FORBIDDEN", "Pelaku perubahan wajib diketahui.", 403);
    return prisma.$transaction(async (tx) => {
      await lockProgram(tx, located.programId);
      await requireActiveProgramActor(tx, actorId, ["ADMIN"]);
      const current = await tx.programAssignment.findUnique({ where: { id } });
      if (!current || current.programId !== located.programId) throw new ApiError("ASSIGNMENT_NOT_FOUND", "Penugasan tidak ditemukan.", 404);
      if (input.status !== undefined || input.acceptedAt !== undefined || input.releasedAt !== undefined) {
        throw new ApiError("USE_ASSIGNMENT_ACTION", "Gunakan aksi terima, lepas, atau alihkan penugasan untuk mengubah status.", 409);
      }
      return tx.programAssignment.update({ where: { id }, data: { notes: input.notes },
        include: { operator: { select: publicUserSelect }, assignedBy: { select: publicUserSelect } } });
    });
  },

  async delete(id: number, actorId: number, programId?: number) {
    const located = await this.findById(id);
    if (programId !== undefined && located.programId !== programId) throw new ApiError("ASSIGNMENT_NOT_FOUND", "Penugasan bukan milik kegiatan ini.", 404);
    return prisma.$transaction(async (tx) => {
      const program = await lockProgram(tx, located.programId);
      const assignment = await tx.programAssignment.findUnique({ where: { id } });
      if (!assignment || assignment.programId !== program.id) throw new ApiError("ASSIGNMENT_NOT_FOUND", "Penugasan tidak ditemukan.", 404);
      await requireActiveProgramActor(tx, actorId, ["ADMIN"]);
      const clearsOwner = program.operatorPengelolaId === assignment.operatorId && (assignment.status === "DITUGASKAN" || assignment.status === "DITERIMA");
      if (clearsOwner) {
        await tx.program.update({ where: { id: program.id, deletedAt: null },
          data: { operatorPengelolaId: null, operatorPengelola: null } });
      }
      await tx.auditLog.create({ data: { userId: actorId, action: "DELETE", entity: "ProgramAssignment", entityId: String(id),
        details: { programId: program.id, operatorId: assignment.operatorId, oldOwnerId: program.operatorPengelolaId,
          newOwnerId: clearsOwner ? null : program.operatorPengelolaId, reason: "Hapus penugasan" } } });
      return tx.programAssignment.delete({ where: { id } });
    });
  },

  async accept(assignmentId: number, operatorId: number, programId?: number) {
    const located = await this.findById(assignmentId);
    if (programId !== undefined && located.programId !== programId) throw new ApiError("ASSIGNMENT_NOT_FOUND", "Penugasan bukan milik kegiatan ini.", 404);
    return prisma.$transaction(async (tx) => {
      const program = await lockProgram(tx, located.programId);
      const assignment = await tx.programAssignment.findUnique({ where: { id: assignmentId } });
      if (!assignment || assignment.programId !== program.id) throw new ApiError("ASSIGNMENT_NOT_FOUND", "Penugasan tidak ditemukan.", 404);
      await requireActiveProgramActor(tx, operatorId, ["OPERATOR"]);
      if (assignment.operatorId !== operatorId || program.operatorPengelolaId !== operatorId) throw new ApiError("FORBIDDEN", "Anda bukan operator pengelola yang ditugaskan.", 403);
      await inspectActiveAssignments(tx, program);
      const transition = await tx.programAssignment.updateMany({
        where: { id: assignmentId, operatorId, status: ProgramAssignmentStatus.DITUGASKAN },
        data: { status: ProgramAssignmentStatus.DITERIMA, acceptedAt: new Date() },
      });
      if (transition.count !== 1) throw new ApiError("INVALID_ASSIGNMENT_STATUS", "Penugasan sudah diproses sebelumnya.", 409);
      await tx.auditLog.create({ data: { userId: operatorId, action: "ACCEPT", entity: "ProgramAssignment", entityId: String(assignmentId),
        details: { programId: program.id, oldOwnerId: operatorId, newOwnerId: operatorId } } });
      return tx.programAssignment.findUniqueOrThrow({ where: { id: assignmentId },
        include: { operator: { select: publicUserSelect }, assignedBy: { select: publicUserSelect } } });
    });
  },

  async release(assignmentId: number, actorId: number, isAdmin: boolean, programId?: number) {
    const located = await this.findById(assignmentId);
    if (programId !== undefined && located.programId !== programId) throw new ApiError("ASSIGNMENT_NOT_FOUND", "Penugasan bukan milik kegiatan ini.", 404);
    return prisma.$transaction(async (tx) => {
      const program = await lockProgram(tx, located.programId);
      const assignment = await tx.programAssignment.findUnique({ where: { id: assignmentId } });
      if (!assignment || assignment.programId !== program.id) throw new ApiError("ASSIGNMENT_NOT_FOUND", "Penugasan tidak ditemukan.", 404);
      // Never trust the caller's boolean as an authorization bypass.
      const actor = await requireActiveProgramActor(tx, actorId, isAdmin ? ["ADMIN"] : ["OPERATOR"]);
      if (actor.role !== "ADMIN" && assignment.operatorId !== actorId) throw new ApiError("FORBIDDEN", "Anda bukan operator yang ditugaskan.", 403);
      const transition = await tx.programAssignment.updateMany({
        where: { id: assignmentId, status: { in: [...activeAssignmentStatuses] } },
        data: { status: "DILEPAS", releasedAt: new Date() },
      });
      if (transition.count !== 1) throw new ApiError("INVALID_ASSIGNMENT_STATUS", "Penugasan sudah dilepas sebelumnya.", 409);
      const clearsOwner = program.operatorPengelolaId === assignment.operatorId;
      if (clearsOwner) {
        await tx.program.update({ where: { id: program.id, deletedAt: null },
          data: { operatorPengelolaId: null, operatorPengelola: null } });
      }
      await tx.auditLog.create({ data: { userId: actorId, action: "RELEASE", entity: "ProgramAssignment", entityId: String(assignmentId),
        details: { programId: program.id, operatorId: assignment.operatorId, oldOwnerId: program.operatorPengelolaId,
          newOwnerId: clearsOwner ? null : program.operatorPengelolaId, reason: "Pelepasan penugasan" } } });
      return tx.programAssignment.findUniqueOrThrow({ where: { id: assignmentId },
        include: { operator: { select: publicUserSelect }, assignedBy: { select: publicUserSelect } } });
    });
  },
};
