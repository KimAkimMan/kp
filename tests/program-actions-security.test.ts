import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ transaction: vi.fn(), update: vi.fn(), head: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { $transaction: mocks.transaction } }));
vi.mock("@/lib/storage", () => ({
  getStorage: () => ({ head: mocks.head }),
  ALLOWED_IMAGE_TYPES: ["image/jpeg", "image/png", "image/webp", "image/gif"],
}));

import { programActions } from "@/modules/programs/program.actions";
import { publicUserSelect } from "@/modules/auth/auth.repository";

const program = {
  id: 1, target: 10, realisasi: 10, realisasiVolume: 10, pagu: 100,
  satuan: "Unit", status: "SEDANG_DIKERJAKAN", deletedAt: null, operatorPengelolaId: 7,
};

function transaction() {
  return {
    $queryRawUnsafe: vi.fn().mockResolvedValue([program]),
    user: { findFirst: vi.fn().mockResolvedValue({ id: 7, nama: "Operator", role: "OPERATOR" }) },
    program: { findFirst: vi.fn().mockResolvedValue(program), update: mocks.update },
    programCost: { findFirst: vi.fn().mockResolvedValue(null) },
    programHistory: { create: vi.fn().mockResolvedValue({ id: 1 }) },
    programProgress: { create: vi.fn().mockResolvedValue({ id: 2 }) },
  };
}

// Emulasi proyeksi Prisma: database tidak mengembalikan field di luar select.
function project(value: Record<string, unknown>, select: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(select).map(([key, rule]) => {
    const entry = value[key];
    if (rule && typeof rule === "object" && "select" in rule && entry && typeof entry === "object") {
      return [key, project(entry as Record<string, unknown>, rule.select as Record<string, unknown>)];
    }
    return [key, entry];
  }));
}

beforeEach(() => {
  vi.clearAllMocks();
  const tx = transaction();
  mocks.transaction.mockImplementation((fn) => fn(tx));
  mocks.update.mockImplementation(({ select }) => {
    const row = {
      ...program, operator: { id: 7, nama: "Operator", passwordHash: "fixture-only", internalSecret: "fixture-only" },
      histories: [], costs: [], internalSecret: "fixture-only",
    };
    return select ? project(row, select) : row;
  });
});

describe("A02 response allowlist", () => {
  it.each(["progress", "complete"])("%s tidak mengambil passwordHash dan memakai DTO allowlist", async (action) => {
    const result = action === "complete"
      ? await programActions.markComplete(1, 7, "Operator")
      : await programActions.addProgress(1, {
          tanggal: "2026-12-01", tahap: "Laporan", nilai: 0, satuan: "Unit",
          keterangan: "Fixture", status: "SEDANG_DIKERJAKAN",
        }, 7, "Operator");
    const query = mocks.update.mock.calls[0][0];
    expect(query.select?.operator).toEqual({ select: publicUserSelect });
    expect(result.program).toMatchObject({ id: 1, operator: { id: 7, nama: "Operator" } });
    expect(JSON.stringify(result)).not.toContain("passwordHash");
    expect(JSON.stringify(result)).not.toContain("internalSecret");
  });
});

describe("A03 upload draft guard", () => {
  const draft = {
    id: 20, programId: 1, reportedById: 7, status: "DRAFT",
    storageKey: "progress/1/photos/fixture.jpg", originalName: "foto.jpg",
  };
  const input = {
    tanggal: "2026-12-01", tahap: "Laporan", nilai: 0, satuan: "Unit",
    keterangan: "Fixture", status: "SEDANG_DIKERJAKAN" as const,
    storageKey: "progress/1/photos/fixture.jpg", originalName: "foto.jpg",
  };

  it("menolak key tanpa draft sebelum menyimpan history atau progres", async () => {
    const tx = {
      ...transaction(),
      programProgress: {
        findFirst: vi.fn().mockResolvedValue(null), findMany: vi.fn().mockResolvedValue([]),
        create: vi.fn().mockResolvedValue({ id: 2 }), update: vi.fn(), deleteMany: vi.fn(),
      },
    };
    mocks.transaction.mockImplementation((fn) => fn(tx));
    await expect(programActions.addProgress(1, input, 7, "Operator")).rejects.toMatchObject({ status: 400 });
    expect(tx.programHistory.create).not.toHaveBeenCalled();
    expect(tx.programProgress.create).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
  });

  function uploadTransaction(drafts: typeof draft[]) {
    const tx = {
      ...transaction(),
      programProgress: {
        findMany: vi.fn().mockResolvedValue(drafts), create: vi.fn(),
        update: vi.fn().mockResolvedValue({ id: 20 }), deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
    };
    mocks.transaction.mockImplementation((fn) => fn(tx));
    mocks.head.mockResolvedValue({ size: 10, contentType: "image/jpeg" });
    return tx;
  }

  it.each([
    ["program lain", { programId: 99 }],
    ["uploader lain", { reportedById: 99 }],
    ["draft sudah dipakai", { status: "DIVERIFIKASI" }],
  ])("menolak %s tanpa mutasi", async (_label, overrides) => {
    const tx = uploadTransaction([{ ...draft, ...overrides }]);
    await expect(programActions.addProgress(1, input, 7, "Operator")).rejects.toMatchObject({ status: 400 });
    expect(tx.programHistory.create).not.toHaveBeenCalled();
    expect(tx.programProgress.update).not.toHaveBeenCalled();
    expect(mocks.head).not.toHaveBeenCalled();
  });

  it("menolak seluruh laporan bila hanya sebagian key punya draft sah", async () => {
    const tx = uploadTransaction([draft]);
    await expect(programActions.addProgress(1, {
      ...input, storageKey: `${draft.storageKey},progress/1/photos/asing.jpg`,
    }, 7, "Operator")).rejects.toMatchObject({ status: 400 });
    expect(tx.programHistory.create).not.toHaveBeenCalled();
  });

  it.each(["application/pdf", undefined])("menolak MIME objek yang tidak sah: %s", async (contentType) => {
    const tx = uploadTransaction([draft]);
    mocks.head.mockResolvedValue({ size: 10, contentType });
    await expect(programActions.addProgress(1, input, 7, "Operator")).rejects.toMatchObject({ status: 400 });
    expect(tx.programHistory.create).not.toHaveBeenCalled();
  });

  it("menolak objek yang sudah hilang", async () => {
    const tx = uploadTransaction([draft]);
    mocks.head.mockRejectedValue(new Error("Fixture missing"));
    await expect(programActions.addProgress(1, input, 7, "Operator")).rejects.toMatchObject({ status: 400 });
    expect(tx.programHistory.create).not.toHaveBeenCalled();
  });

  it.each(["costs/2/privat.pdf", "progress/99/photos/asing.jpg", "progress/1/photos/../asing.jpg",
    "progress/1/photos/fixture.jpg,", "progress/1/photos/fixture.jpg,progress/1/photos/fixture.jpg"])(
    "menolak namespace/daftar key tidak valid: %s", async (storageKey) => {
      const tx = uploadTransaction([draft]);
      await expect(programActions.addProgress(1, { ...input, storageKey }, 7, "Operator"))
        .rejects.toMatchObject({ status: 400 });
      expect(tx.programHistory.create).not.toHaveBeenCalled();
    },
  );

  it.each([1, 2])("menerima %i foto sah dan memakai metadata draft, bukan client", async (count) => {
    const drafts = [draft, { ...draft, id: 21, storageKey: "progress/1/photos/dua.png", originalName: "dua.png" }].slice(0, count);
    const tx = uploadTransaction(drafts);
    const storageKey = drafts.map((row) => row.storageKey).join(",");
    const originalName = drafts.map((row) => row.originalName).join(",");
    await programActions.addProgress(1, { ...input, storageKey, originalName: "klaim-client.pdf" }, 7, "Operator");
    expect(tx.programProgress.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { programId: 1, reportedById: 7, status: "DRAFT", storageKey: { in: drafts.map((row) => row.storageKey) } },
    }));
    expect(tx.programHistory.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ storageKey, originalName }),
    }));
    expect(tx.programProgress.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ storageKey, originalName, status: "DIVERIFIKASI" }),
    }));
    expect(tx.programProgress.create).not.toHaveBeenCalled();
    expect(mocks.head).toHaveBeenCalledTimes(count);
  });
});
