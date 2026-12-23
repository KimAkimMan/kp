import { prisma } from "@/lib/prisma";
import { sumVolumesByUnit } from "@/lib/report-volume";
import type { Prisma, ProgramStatus } from "@/generated/prisma/client";

export const reportRepository = {
  async programSummary(where: Prisma.ProgramWhereInput) {
    const [byStatus, totals, volumes] = await Promise.all([
      prisma.program.groupBy({
        by: ["status"],
        where,
        _count: { _all: true },
      }),
      prisma.program.aggregate({
        where,
        _sum: { pagu: true, penggunaan: true },
      }),
      prisma.program.groupBy({
        by: ["satuan"],
        where,
        _sum: { target: true, realisasi: true },
        orderBy: { satuan: "asc" },
      }),
    ]);
    const count = byStatus.reduce((total, group) => total + group._count._all, 0);
    const byUnit = sumVolumesByUnit(volumes.map(({ satuan, _sum }) => ({
      satuan,
      target: Number(_sum.target ?? 0),
      realisasi: Number(_sum.realisasi ?? 0),
    })));
    return { count, byStatus, totals, byUnit };
  },
};

export type ReportProgramFilters = {
  status?: ProgramStatus;
  periode?: string;
  kecamatan?: string;
  operatorId?: number;
};
