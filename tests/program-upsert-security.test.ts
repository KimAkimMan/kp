import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ transaction: vi.fn(), findUser: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  prisma: { $transaction: mocks.transaction, user: { findUnique: mocks.findUser } },
}));

import { programRepository } from "@/modules/programs/program.repository";
import { parseCreateProgramInput, parseUpdateProgramInput, parseUpsertProgramInput } from "@/modules/programs/program.schema";

const existing = {
  id: 1, kode: "K-1", target: 10, targetAwal: 12, targetVolume: 10,
  realisasi: 8, realisasiVolume: 8, pagu: 100, penggunaan: 50, penggunaanBiaya: 50,
  operatorPengelolaId: 7, operatorPengelola: "Operator 7", deletedAt: null, satuan: "Unit", status: "SEDANG_DIKERJAKAN",
};
const body = {
  kode: "K-1", nama: "Kegiatan", kategori: "Jalan", lokasi: "Lokasi",
  periode: "2026", satuan: "Unit", target: 10,
};

function setup(row: typeof existing | null = existing) {
  const tx = {
$queryRawUnsafe: vi.fn().mockImplementation(async (sql: string, id: number) => sql.includes("User") ? [{ id }] : row ? [{ id: row.id }] : []),
    user: { findFirst: vi.fn().mockImplementation(async ({ where }) => ({
      id: where.id, nama: `Operator ${where.id}`, role: where.id === 1 ? "ADMIN" : "OPERATOR",
    })) },
    programHistory: { create: vi.fn() }, auditLog: { create: vi.fn() },
    program: {
      findFirst: vi.fn().mockResolvedValue(row),
      update: vi.fn().mockImplementation(({ data }) => ({ ...row, ...data })),
      create: vi.fn().mockImplementation(({ data }) => ({ id: 2, ...data })),
    },
    programAssignment: { create: vi.fn(), updateMany: vi.fn(), findFirst: vi.fn() },
  };
  mocks.transaction.mockImplementation((fn) => fn(tx));
  mocks.findUser.mockResolvedValue({ id: 9, nama: "Operator 9", role: "OPERATOR" });
  return tx;
}

beforeEach(() => { vi.clearAllMocks(); });

describe("A12 upsert invariants", () => {
  it.each(["POST", "PUT"])("%s rejects a positive baseline with missing dimensions before persistence", async (method) => {
    const tx = setup(null);
    const input = parseUpsertProgramInput({ ...body, target: 0, targetAwal: 24, satuan: "m3" });
    const result = method === "POST"
      ? programRepository.create({ ...input, createdById: 1 })
      : programRepository.upsertByKode(input, 1);
    await expect(result).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });
    expect(tx.program.create).not.toHaveBeenCalled();
    expect(tx.programAssignment.create).not.toHaveBeenCalled();
  });
  it("menolak target PUT di bawah realisasi sebelum update", async () => {
    const tx = setup();
    await expect(programRepository.upsertByKode(parseUpsertProgramInput({ ...body, target: 7 }), 1))
      .rejects.toMatchObject({ code: "TARGET_BELOW_REALISASI", status: 400 });
    expect(tx.program.update).not.toHaveBeenCalled();
  });

  it("mempertahankan target awal tetapi sinkronkan alias target volume saat target berubah", async () => {
    const tx = setup();
    const result = await programRepository.upsertByKode(parseUpsertProgramInput({ ...body, target: 11, targetChangeReason: "Perubahan lingkup" }), 1);
    expect(result.program).toMatchObject({ target: 11, targetAwal: 12, targetVolume: 11 });
    expect(tx.program.update.mock.calls[0][0].data).not.toHaveProperty("targetAwal");
    expect(tx.program.update.mock.calls[0][0].data).toHaveProperty("targetVolume", 11);
  });

  it("parser PUT membedakan owner tidak dikirim dari permintaan mengosongkan owner", () => {
    expect(parseUpsertProgramInput(body)).not.toHaveProperty("operatorPengelolaId");
    expect(parseUpsertProgramInput({ ...body, operatorPengelolaId: null })).toHaveProperty("operatorPengelolaId", null);
  });

  it.each([9, null])("menolak pergantian owner ke %s lewat jalur tanpa sinkron assignment", async (operatorPengelolaId) => {
    const tx = setup();
    await expect(programRepository.upsertByKode(parseUpsertProgramInput({ ...body, operatorPengelolaId }), 1))
      .rejects.toMatchObject({ code: "USE_PROGRAM_UPDATE", status: 409 });
    expect(tx.program.update).not.toHaveBeenCalled();
    expect(tx.programAssignment.create).not.toHaveBeenCalled();
  });

  it("menolak pagu PUT di bawah penggunaan", async () => {
    const tx = setup();
    await expect(programRepository.upsertByKode(parseUpsertProgramInput({ ...body, pagu: 49 }), 1))
      .rejects.toMatchObject({ code: "PAGU_BELOW_USAGE", status: 400 });
    expect(tx.program.update).not.toHaveBeenCalled();
  });

  it("menolak targetVolume eksplisit yang berbeda dari target kanonis", async () => {
    const tx = setup();
    await expect(programRepository.upsertByKode(parseUpsertProgramInput({ ...body, targetVolume: 7 }), 1))
      .rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });
    expect(tx.program.update).not.toHaveBeenCalled();
  });

  it("menerima nilai batas dan mempertahankan penggunaan/realisasi", async () => {
    setup();
    const result = await programRepository.upsertByKode(parseUpsertProgramInput({
      ...body, target: 8, targetVolume: 8, pagu: 50, targetChangeReason: "Koreksi lingkup",
    }), 1);
    expect(result.program).toMatchObject({ target: 8, pagu: 50, realisasi: 8, penggunaan: 50, targetAwal: 12 });
  });

  it("mempertahankan pagu, kontrak, dan owner bila field tidak dikirim", async () => {
    const tx = setup();
    const result = await programRepository.upsertByKode(parseUpsertProgramInput(body), 1);
    expect(result.program).toMatchObject({ pagu: 100, operatorPengelolaId: 7 });
    const data = tx.program.update.mock.calls[0][0].data;
    for (const key of ["pagu", "nilaiKontrak", "operatorPengelolaId"]) expect(data).not.toHaveProperty(key);
    expect(tx.programAssignment.create).not.toHaveBeenCalled();
  });

  it("menerima owner yang tidak berubah tanpa mengganti model assignment", async () => {
    const tx = setup();
    await expect(programRepository.upsertByKode(parseUpsertProgramInput({ ...body, operatorPengelolaId: 7 }), 1))
      .resolves.toMatchObject({ created: false, program: { operatorPengelolaId: 7 } });
    expect(tx.programAssignment.create).not.toHaveBeenCalled();
    expect(tx.programAssignment.updateMany).not.toHaveBeenCalled();
  });

  it("baseline historis tidak dapat ditimpa meskipun targetAwal eksplisit", async () => {
    setup();
    await expect(programRepository.upsertByKode(parseUpsertProgramInput({ ...body, targetAwal: 13 }), 1))
      .rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });
  });

  it("menolak target nol jika sudah ada realisasi, sama dengan PATCH", async () => {
    setup();
    await expect(programRepository.upsertByKode(parseUpsertProgramInput({ ...body, target: 0 }), 1))
      .rejects.toMatchObject({ code: "TARGET_BELOW_REALISASI", status: 400 });
  });

  it("create melalui PUT tetap menggunakan default lama dan membuat assignment", async () => {
    const tx = setup(null);
    await expect(programRepository.upsertByKode(parseUpsertProgramInput({ ...body, operatorPengelolaId: 9 }), 1))
      .resolves.toMatchObject({ created: true, program: { pagu: 0, nilaiKontrak: null, targetAwal: 10, targetVolume: 10 } });
    expect(tx.programAssignment.create).toHaveBeenCalledWith({ data: expect.objectContaining({
      operatorId: 9, status: "DITUGASKAN", assignedById: 1,
    }) });
  });
});

describe("master activities and planned dates", () => {
  it("persists both assignments when two activities share the same description", async () => {
    const tx = setup();
    for (const [kode, operatorPengelolaId] of [["K-2", 7], ["K-3", 9]] as const) {
      const input = parseCreateProgramInput({ ...body, kode, operatorPengelolaId });
      await expect(programRepository.create({ ...input, createdById: 1 })).resolves.toMatchObject({ kode, operatorPengelolaId });
    }
    expect(tx.program.create).toHaveBeenCalledTimes(2);
    expect(tx.programAssignment.create.mock.calls.map(([args]) => args.data.operatorId)).toEqual([7, 9]);
    expect(tx.auditLog.create.mock.calls.map(([args]) => args.data.action)).toEqual(["ASSIGN", "CREATE", "ASSIGN", "CREATE"]);
  });

  it.each(["POST", "PUT", "PATCH"])("%s normalizes date-only and ISO input before persistence", async (method) => {
    const tx = setup(method === "PATCH" ? existing : null);
    const dates = { tanggalMulai: "2028-02-29", tanggalSelesai: "2028-03-01T00:00:00.000Z" };
    if (method === "POST") await programRepository.create({ ...parseCreateProgramInput({ ...body, ...dates }), createdById: 1 });
    if (method === "PUT") await programRepository.upsertByKode(parseUpsertProgramInput({ ...body, ...dates }), 1);
    if (method === "PATCH") await programRepository.update(1, parseUpdateProgramInput(dates), 1);
    const write = method === "PATCH" ? tx.program.update : tx.program.create;
    expect(write.mock.calls[0][0].data).toMatchObject({
      tanggalMulai: new Date(dates.tanggalMulai), tanggalSelesai: new Date(dates.tanggalSelesai),
    });
  });

  it("clears only explicitly supplied dates and records the change on the audit row", async () => {
    const tx = setup();
    tx.program.findFirst.mockResolvedValueOnce({ ...existing, tanggalMulai: new Date("2028-03-01") });
    await programRepository.update(1, parseUpdateProgramInput({ tanggalMulai: "" }), 1);
    const { data } = tx.program.update.mock.calls[0][0];
    expect(data.tanggalMulai).toBeNull();
    expect(data).not.toHaveProperty("tanggalSelesai");
    expect(tx.auditLog.create.mock.calls[0][0].data.details.schedule).toMatchObject({
      before: { tanggalMulai: "2028-03-01T00:00:00.000Z" }, after: { tanggalMulai: null },
    });
  });

  it.each(["2026-02-29", "2026-02-31T00:00:00Z", "2026-04-31", "2026-01-01T24:11:00Z"])("rejects invalid dates like %s", (tanggalMulai) => {
    for (const parse of [parseCreateProgramInput, parseUpsertProgramInput, parseUpdateProgramInput]) {
      expect(() => parse({ ...body, tanggalMulai })).toThrow(/tanggal valid/);
    }
  });

  it("rejects an inverted schedule before insert", async () => {
    const tx = setup(null);
    const data = parseCreateProgramInput({ ...body, tanggalMulai: "2027-04-01", tanggalSelesai: "2027-03-31" });
    await expect(programRepository.create({ ...data, createdById: 1 })).rejects.toMatchObject({ status: 400 });
    expect(tx.program.create).not.toHaveBeenCalled();
  });
});
