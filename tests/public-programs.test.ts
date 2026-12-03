import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findPublicEligible: vi.fn(),
  findDocumentationPhotos: vi.fn(),
  findVerifiedProgressPhotos: vi.fn(),
}));

vi.mock("@/modules/programs/program.repository", () => ({
  programRepository: {
    findPublicEligible: mocks.findPublicEligible,
    findDocumentationPhotos: mocks.findDocumentationPhotos,
    findVerifiedProgressPhotos: mocks.findVerifiedProgressPhotos,
  },
}));

vi.mock("@/modules/storage/direct-upload.service", () => ({
  presignDownload: vi.fn(),
}));

import { programPublicService } from "@/modules/programs/program-public.service";

function program(id: number, status: string, createdAt: string) {
  return {
    id,
    kode: `PKP-2026-${id}`,
    nama: `Program ${id}`,
    kategori: "Jalan Lingkungan",
    lokasi: "Desa Sukamaju",
    kecamatan: "Kuningan",
    desaKelurahan: "Sukamaju",
    detailLokasi: null,
    status,
    satuan: "m",
    target: 120,
    realisasi: 0,
    pagu: 100000000,
    penggunaan: 0,
    periode: "Tahun Anggaran 2026",
    createdAt: new Date(createdAt),
    updatedAt: new Date(createdAt),
    operator: { nama: "Operator" },
  };
}

function photoFor(id: number, createdAt: string) {
  return {
    id: `photo-${id}`,
    storageKey: `surveys/${id}/photo.jpg`,
    originalName: "photo.jpg",
    mimeType: "image/jpeg",
    caption: null,
    createdAt: new Date(createdAt),
    program: {
      id,
      kode: `PKP-2026-${id}`,
      nama: `Program ${id}`,
      kategori: "Jalan Lingkungan",
      lokasi: "Desa Sukamaju",
      status: "SEDANG_DIKERJAKAN",
    },
  };
}

beforeEach(() => vi.resetAllMocks());

describe("public landing programs", () => {
  it("shows only documented running or completed projects, newest first", async () => {
    mocks.findPublicEligible.mockResolvedValue([
      program(1, "SEDANG_DIKERJAKAN", "2026-12-01T00:00:00Z"),
      program(2, "SELESAI_DIKERJAKAN", "2026-12-02T00:00:00Z"),
      program(3, "SEDANG_DIKERJAKAN", "2026-12-03T00:00:00Z"),
    ]);
    mocks.findDocumentationPhotos.mockResolvedValue([
      photoFor(1, "2026-12-01T01:00:00Z"),
      photoFor(2, "2026-12-02T01:00:00Z"),
    ]);
    mocks.findVerifiedProgressPhotos.mockResolvedValue([]);

    const result = await programPublicService.list({}, 1, 6);

    expect(result.data.map((row) => row.id)).toEqual([2, 1]);
    expect(result.meta.total).toBe(2);
  });
});
