import { afterEach, describe, expect, it, vi } from "vitest";
import type { AuthenticatedUser } from "@/modules/auth/auth.types";
import { programActions } from "@/modules/programs/program.actions";
import { programHistoryService } from "@/modules/programs/program-history.service";
import { parseProgressInput } from "@/modules/programs/program.action.schema";

const db = vi.hoisted(() => ({ transaction: vi.fn(), historyPhoto: vi.fn(), head: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { $transaction: db.transaction, programHistory: { findUnique: db.historyPhoto } } }));
vi.mock("@/lib/storage", () => ({ getStorage: () => ({ head: db.head }), ALLOWED_IMAGE_TYPES: ["image/jpeg"] }));
vi.mock("@/modules/storage/direct-upload.service", () => ({
  presignDownload: async (key: string, name: string, mimeType: string, mode: string) => ({ downloadUrl: mode + "/" + key }),
}));

const operator = { id: 7, nama: "Operator", role: "OPERATOR" } as AuthenticatedUser;
const report = {
  tanggal: "2026-12-23", tahap: "Tahap 1", nilai: 20, satuan: "Unit", keterangan: "A & B",
  status: "BELUM_DIKERJAKAN" as const,
};
const draft = { id: 15, programId: 1, status: "DRAFT", reportedById: 7, storageKey: "progress/1/photos/7/a.jpg", originalName: "a.jpg" };

type Data = Record<string, unknown>;
function setup(overrides: Data = {}) {
  const histories: Data[] = [];
  const program = {
    id: 1, operatorPengelolaId: 7, status: "BELUM_DIKERJAKAN", realisasi: 0, target: 100, pagu: 1000,
    satuan: report.satuan, histories, ...overrides,
  };
  const entries = new Map<string, Data>();
  const save = ({ data }: { data: Data }) => {
    entries.set(String(data.operationId), data);
    return data;
  };
  const tx = {
    $queryRawUnsafe: vi.fn().mockResolvedValue([{ id: 1 }]),
    user: { findFirst: vi.fn().mockResolvedValue(operator) },
    program: {
      findFirst: vi.fn().mockResolvedValue(program), findUniqueOrThrow: vi.fn().mockResolvedValue(program),
      update: vi.fn(({ data }: { data: Data }) => Object.assign(program, data)),
    },
    programProgress: {
      findMany: vi.fn().mockResolvedValue([draft]),
      findUnique: vi.fn(({ where }) => entries.get(where.programId_reportedById_operationId.operationId)),
      create: vi.fn(save), update: vi.fn(save), deleteMany: vi.fn(),
    },
    programHistory: {
      create: vi.fn(({ data }: { data: Data }) => {
        const row = { id: histories.length + 1, ...data };
        histories.push(row);
        return row;
      }),
      findFirst: vi.fn(({ where }) => histories.find((row) => row.storageKey === where.storageKey)),
    },
    programCost: { findFirst: vi.fn().mockResolvedValue(null) },
  };
  db.transaction.mockImplementation(fn => fn(tx));
  db.historyPhoto.mockImplementation(({ where }) => ({ ...histories.find(row => row.id === where.id), program }));
  db.head.mockResolvedValue({ contentType: "image/jpeg", size: 100 });
  return { tx, program, histories };
}

afterEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
});

describe("progress submission and retries", () => {
  it("replays a lost response even after reaching the target and consuming the draft", async () => {
    const { tx, program, histories } = setup({ target: 20 });
    const input = { ...report, storageKey: draft.storageKey };
    const save = () => programActions.addProgress(1, input, 7, "Operator", "request-a");
    const first = await save();
    tx.programProgress.findMany.mockResolvedValue([]);
    const retry = await save();
    expect(retry.history).toEqual(first.history);
    expect(retry.progress).toMatchObject({ historyId: 1, operationId: "request-a", requestedStatus: report.status });
    expect(tx.programProgress.findUnique).toHaveBeenCalledWith({ where: {
      programId_reportedById_operationId: { programId: 1, reportedById: 7, operationId: "request-a" },
    } });
    expect(tx.programProgress.findMany).toHaveBeenCalledOnce();
    expect(tx.program.update).toHaveBeenCalledOnce();
    expect(histories).toHaveLength(1);
    expect(program.realisasi).toBe(20);
  });

  it("allows a new intentional submission, including reports without attachments", async () => {
    const { program, histories } = setup();
    for (const key of ["a", "a", "b", "b"]) await programActions.addProgress(1, report, 7, "Operator", key);
    expect(program.realisasi).toBe(40);
    expect(histories).toHaveLength(2);
  });

  it.each([{ nilai: 21 }, { keterangan: "C" }, { status: "SEDANG_DIKERJAKAN" as const }, { storageKey: draft.storageKey }])(
    "rejects reuse of the same key with a different report %j", async (change) => {
      const { histories } = setup();
      await programActions.addProgress(1, report, 7, "Operator", "a");
      await expect(programActions.addProgress(1, { ...report, ...change }, 7, "Operator", "a"))
        .rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT", status: 409 });
      expect(histories).toHaveLength(1);
    },
  );

  it.each([
    ["BELUM_DIKERJAKAN", 0, "BELUM_DIKERJAKAN", "BELUM_DIKERJAKAN"],
    ["BELUM_DIKERJAKAN", 0, "SEDANG_DIKERJAKAN", "SEDANG_DIKERJAKAN"],
    ["BELUM_DIKERJAKAN", 2, "BELUM_DIKERJAKAN", "SEDANG_DIKERJAKAN"],
    ["SEDANG_DIKERJAKAN", 0, "BELUM_DIKERJAKAN", "SEDANG_DIKERJAKAN"],
  ] as const)("keeps program and history consistent for %s + %s (%s)", async (start, nilai, status, expected) => {
    const { program, histories } = setup({ status: start });
    await programActions.addProgress(1, { ...report, nilai, status }, 7, "Operator");
    expect(program.status).toBe(expected);
    expect(histories[0].status).toBe(expected);
  });

  it("accepts 0.1 + 0.2 and rejects 0.1 + 0.201 at target 0.3", async () => {
    const { histories, program } = setup({ realisasi: 0.1, target: 0.3 });
    await expect(programActions.addProgress(1, { ...report, nilai: 0.201 }, 7, "Operator"))
      .rejects.toMatchObject({ code: "PROGRESS_EXCEEDS_TARGET" });
    await programActions.addProgress(1, { ...report, nilai: 0.2 }, 7, "Operator");
    expect(histories).toHaveLength(1);
    expect(program.realisasi).toBe(0.3);
  });
});

describe("completion", () => {
  it("retrieves verified completion evidence after reloading and replays the same submission once", async () => {
    const { tx, histories } = setup({ realisasi: 100 });
    const finish = () => programActions.markComplete(1, 7, "Operator", draft.storageKey);
    await finish();
    await finish();
    expect(histories).toHaveLength(1);
    expect(histories[0]).toMatchObject({ foto: true, storageKey: draft.storageKey, originalName: draft.originalName });
    expect(tx.programProgress.deleteMany).toHaveBeenCalledWith({ where: {
      programId: 1, reportedById: 7, id: { in: [draft.id] }, status: "DRAFT",
    } });
    const result = await programHistoryService.downloadPhoto(1, operator);
    expect(result.downloads[0].attachmentUrl).toBe("attachment/" + draft.storageKey);
  });

  it("does not lock the activity when one of the completion photos is missing", async () => {
    const { tx, histories } = setup({ realisasi: 100 });
    await expect(programActions.markComplete(1, 7, "Operator", draft.storageKey + ",progress/1/photos/7/lost.jpg"))
      .rejects.toMatchObject({ code: "INVALID_PROGRESS_UPLOAD" });
    expect(tx.program.update).not.toHaveBeenCalled();
    expect(histories).toHaveLength(0);
  });

  it("rejects reports before start and uses the WIB day for completion without overwriting the planned end", async () => {
    const tanggalSelesai = new Date("2027-12-31");
    const { program, histories } = setup({ tanggalMulai: new Date("2027-01-01"), tanggalSelesai, realisasi: 100 });
    vi.useFakeTimers().setSystemTime(new Date("2026-12-31T16:59:59Z"));
    expect(() => parseProgressInput({ ...report, tanggal: "2026-02-31" })).toThrow();
    await expect(programActions.addProgress(1, { ...report, nilai: 0 }, 7, "Operator"))
      .rejects.toMatchObject({ code: "PROGRAM_NOT_STARTED" });
    await expect(programActions.markComplete(1, 7, "Operator")).rejects.toMatchObject({ code: "PROGRAM_NOT_STARTED" });
    expect(histories).toHaveLength(0);
    const midnight = new Date("2026-12-31T17:00:00Z");
    vi.setSystemTime(midnight);
    await programActions.markComplete(1, 7, "Operator");
    expect(program).toMatchObject({ tanggalSelesai, status: "SELESAI_DIKERJAKAN" });
    expect(histories[0]).toMatchObject({ tanggal: midnight, foto: false, storageKey: null });
  });
});
