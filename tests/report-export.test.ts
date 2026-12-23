import ExcelJS from "exceljs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Program } from "@/app/types";
import { computeStats } from "@/app/components/PimpinanAchievementSection";
import { downloadAchievementExcel } from "@/app/utils/achievement-export";
import {
  downloadReportExcel,
  downloadReportPdf,
} from "@/app/utils/report-export";

const program: Program = {
  id: 1,
  kode: "JLN-001",
  nama: "Peningkatan Jalan Desa",
  kategori: "Jalan",
  lokasi: "Desa Mekar",
  periode: "2025",
  satuan: "meter",
  targetAwal: 100,
  target: 100,
  realisasi: 60,
  status: "Sedang Dikerjakan",
  update: "2025-03-01",
  sumber: "APBD",
  catatan: "",
  pagu: 100000,
  penggunaan: 60000,
  histories: [],
  costs: [],
};

const options = {
  programs: [program],
  yearFilter: "2025",
  categoryFilter: "Jalan",
  generatedBy: "Admin",
};

describe("report exports", () => {
  let downloadedBlob: Blob | undefined;
  let downloadLink: {
    href: string;
    download: string;
    click: ReturnType<typeof vi.fn>;
    remove: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    downloadedBlob = undefined;
    downloadLink = {
      href: "",
      download: "",
      click: vi.fn(),
      remove: vi.fn(),
    };
    vi.stubGlobal("document", {
      createElement: vi.fn(() => downloadLink),
      body: { appendChild: vi.fn() },
    });
    vi.stubGlobal("window", { setTimeout: vi.fn() });
    vi.spyOn(URL, "createObjectURL").mockImplementation((blob) => {
      if (blob instanceof Blob) downloadedBlob = blob;
      return "blob:report";
    });
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("creates a real xlsx containing only the supplied filtered programs", async () => {
    await downloadReportExcel(options);

    expect(downloadLink.download).toBe(
      "Laporan-Capaian-Permukiman-Kuningan.xlsx",
    );
    expect(downloadedBlob?.type).toBe(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await downloadedBlob!.arrayBuffer());
    const worksheet = workbook.getWorksheet("Laporan Capaian");

    expect(worksheet?.getCell("C8").value).toBe("Peningkatan Jalan Desa");
    expect(worksheet?.getCell("J8").value).toBe(100000);
    expect(worksheet?.rowCount).toBe(8);
  });

  it("exports the selected year with kilometres converted to metres", async () => {
    const rows = computeStats([
      { ...program, satuan: "km", target: 2, realisasi: 2 },
      { ...program, target: 200, realisasi: 0 },
      { ...program, periode: "2026" },
    ], "tahunan", "2025");
    await downloadAchievementExcel(rows, "Tahun 2025", "Tahunan_2025");

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await downloadedBlob!.arrayBuffer());
    const sheet = workbook.getWorksheet("Capaian Kegiatan")!;
    expect(sheet.getCell("A2").value).toBe("Periode: Tahun 2025");
    expect(sheet.rowCount).toBe(6);
    expect(sheet.getCell("B6").value).toBe("m'");
    expect(sheet.getCell("C6").value).toBe(2200);
    expect(sheet.getCell("D6").value).toBe(2000);
    expect(sheet.getCell("E6").value).toBe(200);
    expect(sheet.getCell("F6").value).toBe(90.9);
    expect(sheet.getCell("C6").numFmt).toBe("#,##0.###");
  });

  it("creates a PDF file instead of opening the print dialog", async () => {
    downloadReportPdf(options);

    expect(downloadLink.download).toBe(
      "Laporan-Capaian-Permukiman-Kuningan.pdf",
    );
    expect(downloadedBlob?.type).toBe("application/pdf");
    const pdfBytes = new Uint8Array(await downloadedBlob!.arrayBuffer());
    expect(new TextDecoder().decode(pdfBytes.slice(0, 5))).toBe("%PDF-");
  });
});
