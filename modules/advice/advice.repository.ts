import { prisma } from "@/lib/prisma";
import { ApiError } from "@/lib/http/api-error";
import { lockProgram, requireActiveProgramActor } from "../programs/program-mutation.guard";
import type { AdviceStatus } from "@/generated/prisma/client";
import { publicUserSelect } from "../auth/auth.repository";

export type AdviceListFilters = {
  search?: string;
  status?: AdviceStatus;
  operatorId?: number;
  pagination?: { skip: number; pageSize: number };
};

export const adviceRepository = {
  async findMany(filters: AdviceListFilters = {}) {
    const where: Record<string, unknown> = {};
    if (filters.status !== undefined) where.status = filters.status;
    if (filters.operatorId !== undefined) where.operatorId = filters.operatorId;
    if (filters.search !== undefined) {
      const search = filters.search;
      where.AND = [
        {
          OR: [
            { namaKegiatan: { contains: search } },
            { identitasPimpinan: { contains: search } },
            { operatorPenerima: { contains: search } },
            { isi: { contains: search } },
          ],
        },
      ];
    }
    const [items, total] = await Promise.all([
      prisma.adviceRecord.findMany({
        where,
        include: { program: true, pimpinan: { select: publicUserSelect }, operator: { select: publicUserSelect } },
        orderBy: { createdAt: "desc" },
        ...(filters.pagination === undefined
          ? {}
          : { skip: filters.pagination.skip, take: filters.pagination.pageSize }),
      }),
      prisma.adviceRecord.count({ where }),
    ]);
    return { items, total };
  },

  findById(id: string) {
    return prisma.adviceRecord.findUnique({
      where: { id },
      include: { program: true, pimpinan: { select: publicUserSelect }, operator: { select: publicUserSelect } },
    });
  },

  create(input: {
    id: string;
    idKegiatan: number;
    namaKegiatan: string;
    identitasPimpinan: string;
    pimpinanId: number;
    operatorPenerima: string;
    operatorId?: number | null;
    isi: string;
    tanggal: Date;
    status: AdviceStatus;
  }) {
    return prisma.$transaction(async tx => {
      // Assignment changes also lock Program. Bind the message to its actual recipient at send time.
      const program = await lockProgram(tx, input.idKegiatan);
      const operatorId = program.operatorPengelolaId;
      if (operatorId == null) {
        throw new ApiError("PROGRAM_UNASSIGNED", "Tunggu penugasan operator sebelum mengirim arahan.", 409);
      }
      if (input.operatorId != null && input.operatorId !== operatorId) {
        throw new ApiError("ASSIGNMENT_CHANGED", "Operator pengelola telah berubah. Muat ulang dan periksa penerima arahan.", 409);
      }
      const operator = await requireActiveProgramActor(tx, operatorId, ["OPERATOR"]);
      return tx.adviceRecord.create({
        data: { ...input, operatorId, operatorPenerima: operator.nama, namaKegiatan: program.nama },
        include: { program: true, pimpinan: { select: publicUserSelect }, operator: { select: publicUserSelect } },
      });
    });
  },

  update(id: string, data: { status?: AdviceStatus }) {
    return prisma.adviceRecord.update({
      where: { id },
      data,
      include: { program: true, pimpinan: { select: publicUserSelect }, operator: { select: publicUserSelect } },
    });
  },

  async delete(id: string, userId: number) {
    const [deleted] = await prisma.$transaction([
      prisma.adviceRecord.delete({ where: { id }, select: { id: true } }),
      prisma.auditLog.create({
        data: {
          userId,
          action: "DELETE",
          entity: "AdviceRecord",
          entityId: id,
          details: {},
        },
        select: { id: true },
      }),
    ]);
    return deleted;
  },
};
