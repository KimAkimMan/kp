import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ transaction: vi.fn(), findUser: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  prisma: { $transaction: mocks.transaction, user: { findUnique: mocks.findUser } },
}));

import { programRepository } from "@/modules/programs/program.repository";
import { parseUpsertProgramInput } from "@/modules/programs/program.schema";

const existing = {
  id: 1, kode: "K-1", target: 10, targetAwal: 12, targetVolume: 10,
  realisasi: 8, realisasiVolume: 8, pagu: 100, penggunaan: 50, penggunaanBiaya: 50,
  operatorPengelolaId: 7, operatorPengelola: "Operator 7", deletedAt: null,
};
const body = {
  kode: "K-1", nama: "Kegiatan", kategori: "Jalan", lokasi: "Lokasi",
  periode: "2026", satuan: "Unit", target: 10,
};

function setup(row: typeof existing | null = existing) {
  const tx = {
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
  it("menolak target PUT di bawah realisasi sebelum update", async () => {
    const tx = setup();
    await expect(programRepository.upsertByKode(parseUpsertProgramInput({ ...body, target: 7 }), 1))
      .rejects.toMatchObject({ code: "TARGET_BELOW_REALISASI", status: 400 });
    expect(tx.program.update).not.toHaveBeenCalled();
  });

  it("mempertahankan target awal dan target volume ketika tidak dikirim", async () => {
    const tx = setup();
    const result = await programRepository.upsertByKode(parseUpsertProgramInput({ ...body, target: 11 }), 1);
    expect(result.program).toMatchObject({ target: 11, targetAwal: 12, targetVolume: 10 });
    expect(tx.program.update.mock.calls[0][0].data).not.toHaveProperty("targetAwal");
    expect(tx.program.update.mock.calls[0][0].data).not.toHaveProperty("targetVolume");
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

  it("menolak targetVolume eksplisit di bawah realisasi", async () => {
    const tx = setup();
    await expect(programRepository.upsertByKode(parseUpsertProgramInput({ ...body, targetVolume: 7 }), 1))
      .rejects.toMatchObject({ code: "TARGET_BELOW_REALISASI", status: 400 });
    expect(tx.program.update).not.toHaveBeenCalled();
  });

  it("menerima nilai batas dan mempertahankan penggunaan/realisasi", async () => {
    setup();
    const result = await programRepository.upsertByKode(parseUpsertProgramInput({
      ...body, target: 8, targetVolume: 8, pagu: 50,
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

  it("hanya memperbarui baseline ketika targetAwal eksplisit", async () => {
    setup();
    await expect(programRepository.upsertByKode(parseUpsertProgramInput({ ...body, targetAwal: 13 }), 1))
      .resolves.toMatchObject({ program: { targetAwal: 13, targetVolume: 10 } });
  });

  it("tidak mengubah kebijakan target nol PATCH yang ditunda", async () => {
    setup();
    await expect(programRepository.upsertByKode(parseUpsertProgramInput({ ...body, target: 0 }), 1))
      .resolves.toMatchObject({ program: { target: 0, targetAwal: 12 } });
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
