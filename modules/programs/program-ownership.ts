import type { Prisma, Program } from "@/generated/prisma/client";
import { ApiError } from "@/lib/http/api-error";
import { activeAssignmentStatuses, requireActiveProgramActor } from "./program-mutation.guard";

/** Call only after locking Program. Conflicting legacy rows require explicit review, never bulk cleanup. */
export async function inspectActiveAssignments(tx: Prisma.TransactionClient, program: Program) {
  const assignments = await tx.programAssignment.findMany({
    where: { programId: program.id, status: { in: [...activeAssignmentStatuses] } },
  });
  if (assignments.length > 1 || assignments.some((item) => item.operatorId !== program.operatorPengelolaId)) {
    throw new ApiError("ASSIGNMENT_CONFLICT", "Penugasan lama tidak konsisten. Admin perlu meninjau dan melepas penugasan yang konflik terlebih dahulu.", 409);
  }
  return assignments;
}

/** DITUGASKAN already owns the program; acceptance only acknowledges that assignment. */
export async function assignProgramOwner(
  tx: Prisma.TransactionClient, program: Program, operatorId: number | null, actorId: number, notes?: string,
) {
  await requireActiveProgramActor(tx, actorId, ["ADMIN"]);
  if (program.status === "SELESAI_DIKERJAKAN") {
    throw new ApiError("PROGRAM_COMPLETED", "Kegiatan sudah selesai dan tidak dapat dialihkan penugasannya.", 409);
  }
  const active = await inspectActiveAssignments(tx, program);
  if (operatorId === program.operatorPengelolaId) {
    throw new ApiError("OPERATOR_ALREADY_ASSIGNED", "Operator sudah menjadi pengelola kegiatan ini.", 409);
  }
  const reason = notes?.trim();
  if (program.operatorPengelolaId !== null && !reason) {
    throw new ApiError("ASSIGNMENT_REASON_REQUIRED", "Alasan alih atau pelepasan penugasan wajib diisi.", 400);
  }
  const operator = operatorId === null ? null : await requireActiveProgramActor(tx, operatorId, ["OPERATOR"]);
  if (active.length) {
    const released = await tx.programAssignment.updateMany({
      where: { id: active[0].id, status: { in: [...activeAssignmentStatuses] } },
      data: { status: "DILEPAS", releasedAt: new Date() },
    });
    if (released.count !== 1) throw new ApiError("ASSIGNMENT_CONFLICT", "Penugasan telah berubah. Muat ulang kegiatan sebelum mengalihkan tugas.", 409);
  }
  const assignment = operator ? await tx.programAssignment.create({
    data: { programId: program.id, operatorId: operator.id, assignedById: actorId,
      status: "DITUGASKAN", assignedAt: new Date(), notes: reason ?? null },
    include: { operator: { select: { id: true, nama: true, email: true, role: true } },
      assignedBy: { select: { id: true, nama: true, role: true } } },
  }) : null;
  await tx.program.update({ where: { id: program.id, deletedAt: null },
    data: { operatorPengelolaId: operatorId, operatorPengelola: operator?.nama ?? null } });
  await tx.auditLog.create({ data: {
    userId: actorId, action: "ASSIGN", entity: "Program", entityId: String(program.id),
    details: { oldOwnerId: program.operatorPengelolaId, newOwnerId: operatorId, reason: reason ?? null },
  } });
  return assignment;
}
