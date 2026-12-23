import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@/generated/prisma/client";
import { GET } from "@/app/api/reports/summary/route";

const program = vi.hoisted(() => ({ groupBy: vi.fn(), aggregate: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { program } }));
vi.mock("@/modules/auth/auth.context", () => ({
  requireUser: async () => ({ role: "OPERATOR", id: 7 }),
}));

const summarize = async () => {
  const response = await GET(new NextRequest("http://localhost/api/reports/summary?periode=2026"));
  expect(response.status).toBe(200);
  return (await response.json()).data;
};

describe("GET /reports/summary", () => {
  beforeEach(() => vi.resetAllMocks());

  it("sums money globally and reports volumes by compatible unit under the same filters", async () => {
    const where = { deletedAt: null, operatorPengelolaId: 7, periode: { contains: "2026" } };
    program.aggregate.mockResolvedValue({ _sum: { pagu: new Prisma.Decimal(500), penggunaan: new Prisma.Decimal(100) } });
    program.groupBy.mockResolvedValueOnce([
      { status: "SEDANG_DIKERJAKAN", _count: { _all: 3 } },
      { status: "SELESAI_DIKERJAKAN", _count: { _all: 1 } },
    ]).mockResolvedValueOnce([
      { satuan: "ha", _sum: { target: new Prisma.Decimal("0.001"), realisasi: 0 } },
      { satuan: "km", _sum: { target: new Prisma.Decimal(2), realisasi: new Prisma.Decimal(2) } },
      { satuan: "m'", _sum: { target: new Prisma.Decimal(200), realisasi: 0 } },
      { satuan: "Unit", _sum: { target: 5, realisasi: 1 } },
    ]);

    const data = await summarize();
    expect(program.aggregate).toHaveBeenCalledWith({ where, _sum: { pagu: true, penggunaan: true } });
    expect(program.groupBy).toHaveBeenCalledWith(expect.objectContaining({
      where, by: ["satuan"], _sum: { target: true, realisasi: true },
    }));
    expect(data.count).toBe(4);
    expect(data.totals).toEqual({ _sum: { pagu: 500, penggunaan: 100 } });
    expect(data.byUnit).toEqual([
      { satuan: "ha", target: 0.001, realisasi: 0 },
      { satuan: "m'", target: 2200, realisasi: 2000 },
      { satuan: "Unit", target: 5, realisasi: 1 },
    ]);
  });

  it("does not invent a unit for an empty report", async () => {
    program.groupBy.mockResolvedValue([]);
    program.aggregate.mockResolvedValue({ _sum: { pagu: null, penggunaan: null } });
    expect(await summarize()).toMatchObject({ count: 0, byStatus: [], byUnit: [] });
  });
});
