import { beforeEach, describe, expect, it, vi } from "vitest";
import { ProgramStatus } from "@/generated/prisma/client";
import { ApiError } from "@/lib/http/api-error";

const repositories = vi.hoisted(() => ({
  programSummary: vi.fn(async (where: unknown) => where),
  categories: vi.fn(async () => []),
  units: vi.fn(async () => []),
  periods: vi.fn(async () => []),
  districts: vi.fn(async () => []),
  villages: vi.fn(async (kecamatanId: number) => kecamatanId),
}));

vi.mock("@/modules/reports/report.repository", () => ({
  reportRepository: { programSummary: repositories.programSummary },
}));
vi.mock("@/modules/reference-data/reference-data.repository", () => ({
  referenceDataRepository: {
    categories: repositories.categories,
    units: repositories.units,
    periods: repositories.periods,
    districts: repositories.districts,
    villages: repositories.villages,
  },
}));

import { reportService } from "@/modules/reports/report.service";
import { referenceDataService } from "@/modules/reference-data/reference-data.service";

beforeEach(() => vi.clearAllMocks());

describe("report summary service", () => {
  it("passes only active-program constraints and requested summary filters", async () => {
    await reportService.summary({
      status: ProgramStatus.SEDANG_DIKERJAKAN,
      periode: "2026",
      kecamatan: "Kuningan",
      operatorId: 7,
    });

    expect(repositories.programSummary).toHaveBeenCalledWith({
      deletedAt: null,
      status: ProgramStatus.SEDANG_DIKERJAKAN,
      periode: { contains: "2026" },
      kecamatan: "Kuningan",
      operatorPengelolaId: 7,
    });
  });

  it("rejects an unsupported status without querying the repository", () => {
    expect(() => reportService.summary({ status: "UNKNOWN" as ProgramStatus })).toThrowError(ApiError);
    expect(repositories.programSummary).not.toHaveBeenCalled();
  });
});

describe("reference data service", () => {
  it("rejects invalid district identifiers before looking up villages", () => {
    for (const id of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => referenceDataService.villages(id)).toThrowError(ApiError);
    }
    expect(repositories.villages).not.toHaveBeenCalled();
  });

  it("forwards a valid district identifier to the repository", async () => {
    await expect(referenceDataService.villages(12)).resolves.toBe(12);
    expect(repositories.villages).toHaveBeenCalledWith(12);
  });
});
