import { inflateSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CostItem, Program } from "@/app/types";
import { downloadActivityPdf } from "@/app/utils/activity-export";

const program: Program = {
  id: 12,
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

describe("activity PDF export", () => {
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
      return "blob:activity";
    });
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  async function exportedCostTable(costs: CostItem[]) {
    const penggunaan = costs.filter((c) => c.status === "DIVERIFIKASI").reduce((sum, c) => sum + c.nominal, 0);
    downloadActivityPdf({ ...program, penggunaan, costs }, "Admin");
    // Inspect the actual text emitted by jsPDF in the compressed page streams.
    const pdf = Buffer.from(await downloadedBlob!.arrayBuffer()).toString("latin1");
    const pages = Array.from(pdf.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g), ([, stream]) =>
      inflateSync(Buffer.from(stream, "latin1")).toString("latin1"));
    return pages.join("\n").split("Riwayat Biaya Terverifikasi")[1];
  }

  it("prints only verified cost rows, without rejected or pending amounts", async () => {
    const base = { tanggal: "2026-11-01", input: "Operator", bukti: false };
    const content = await exportedCostTable([
      { ...base, status: "DIVERIFIKASI", nominal: 10000, uraian: "Beton" },
      { ...base, status: "DITOLAK", nominal: 20000, uraian: "Besi" },
      { ...base, status: "DIAJUKAN", nominal: 30000, uraian: "Batu" },
    ]);
    expect(content).toContain("Beton");
    expect(content).toContain("Rp 10.000");
    expect(content).not.toMatch(/Besi|Batu|20\.000|30\.000/);
  });

  it("shows a verified-cost empty state if all costs are pending", async () => {
    const content = await exportedCostTable([
      { tanggal: "2026-11-01", status: "DIAJUKAN", nominal: 30000, uraian: "Batu", input: "Operator", bukti: false },
    ]);
    expect(content).toContain("Belum ada biaya terverifikasi.");
    expect(content).not.toContain("Batu");
  });

  it("downloads a valid PDF scoped to the selected activity", async () => {
    downloadActivityPdf(program, "Admin");

    expect(downloadLink.download).toBe("Detail-Kegiatan-peningkatan-jalan-desa.pdf");
    expect(downloadLink.click).toHaveBeenCalledOnce();
    expect(downloadedBlob?.type).toBe("application/pdf");
    expect(new TextDecoder().decode(await downloadedBlob!.arrayBuffer()).slice(0, 5)).toBe("%PDF-");
  });
});
