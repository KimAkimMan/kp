import { describe, expect, it } from "vitest";
import { calculateSummary, formatUnitSymbol, quantity } from "../app/utils/helpers";
import { mapApiProgramToProgram } from "@/app/utils/api-mappers";
import { sanitizeText } from "../modules/programs/input-sanitizer";

describe("meter-length unit formatting", () => {
  it("preserves apostrophes in new text and displays previously escaped units", () => {
    expect(sanitizeText("m'")).toBe("m'");
    expect(formatUnitSymbol("m&#039;")).toBe("m'");
    expect(formatUnitSymbol("Meter persegi (m²)")).toBe("m2");
  });

  it("keeps the original unit and all three stored decimals on individual rows", () => {
    expect(quantity(2, "km")).toBe("2 km");
    expect(quantity(1.125, "Kilometer")).toBe("1,125 km");
    expect(quantity(0.001, "ha")).toBe("0,001 ha");
    expect(formatUnitSymbol("kilometer persegi")).toBe("kilometer persegi");
  });

  it("converts lengths and keeps unrelated quantities separate in dashboard totals", () => {
    const { volume } = calculateSummary([
      { satuan: "km", target: 2, realisasi: 2 },
      { satuan: "meter", target: 200, realisasi: 0 },
      { satuan: "ha", target: 0.3, realisasi: 0.1 },
      { satuan: "Unit", target: 2, realisasi: 1 },
    ].map(mapApiProgramToProgram));
    expect(volume).toMatchObject([
      { satuan: "m'", target: 2200, realisasi: 2000, sisa: 200 },
      { satuan: "ha", target: 0.3, realisasi: 0.1, sisa: 0.2 },
      { satuan: "Unit", target: 2, realisasi: 1, sisa: 1 },
    ]);
    expect(volume[0].persentase).toBeCloseTo(90.91);
  });
});
