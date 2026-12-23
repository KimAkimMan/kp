import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { computeStats, PimpinanAchievementSection } from "@/app/components/PimpinanAchievementSection";

const chart = vi.hoisted(() => vi.fn<(props: { items: unknown[] }) => null>(() => null));
vi.mock("@/app/components/Charts", () => ({ HorizontalPercentageBarChart: chart }));

const programs = [
  { kategori: "Jalan", satuan: "m", periode: "Tahun 2025", target: 100, realisasi: 100 },
  { kategori: "Jalan", satuan: "m", periode: "Tahun 2026", target: 100, realisasi: 0 },
  { kategori: "Jalan", satuan: "km", periode: "2029", target: 2, realisasi: 2 },
  { kategori: "Jalan", satuan: "meter", periode: "2029", target: 200, realisasi: 0 },
  { kategori: "Jalan", satuan: "m", periode: "", target: 25, realisasi: 0 },
];

function renderYear(yearFilter: string) {
  return renderToStaticMarkup(createElement(PimpinanAchievementSection, { programs, yearFilter }));
}

describe("annual achievements", () => {
  afterEach(() => { vi.clearAllMocks(); vi.useRealTimers(); });

  it("uses the public year on first render even in a different calendar year", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-20"));
    const html = renderYear("2025");
    expect(html).toContain("Tahun 2025");
    expect(html).toContain("100,0%");
    expect(html).toContain('value="2029"');
    expect(chart.mock.calls[0][0].items).toMatchObject([
      { target: 100, realisasi: 100, persentase: 100 },
    ]);
    expect(renderYear("2026")).toContain("Jalan: 0,0%");
    expect(renderYear("2024")).toContain("Belum ada data kegiatan untuk periode ini.");
  });

  it("uses the latest available year when the dashboard has no data this year", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2027-06-20"));
    const html = renderToStaticMarkup(createElement(PimpinanAchievementSection, { programs }));
    expect(html).toContain("Tahun 2029");
    expect(html).toContain("90,9%");
    expect(html).toContain(">2.200</td>");
    expect(html).toContain(">2.000</td>");
    expect(chart.mock.calls[0][0].items).toMatchObject([
      { satuan: "m'", target: 2200, realisasi: 2000, sisa: 200 },
    ]);
  });

  it("scales only the selected year's data for estimated months and quarters", () => {
    expect(computeStats(programs, "triwulan", "2029")).toMatchObject([{ target: 550, realisasi: 500 }]);
    expect(computeStats(programs, "bulanan", "2025")).toMatchObject([{ target: 100 / 12, realisasi: 100 / 12 }]);
  });
});
