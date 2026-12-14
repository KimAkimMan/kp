import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ transaction: vi.fn(), locateAssignment: vi.fn(), locateCost: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: {
  $transaction: mocks.transaction,
  programAssignment: { findUnique: mocks.locateAssignment },
  programCost: { findUnique: mocks.locateCost },
} }));
vi.mock("@/lib/storage", () => ({ getStorage: vi.fn(), ALLOWED_IMAGE_TYPES: ["image/jpeg"] }));

import { programRepository } from "@/modules/programs/program.repository";
import { programAssignmentRepository } from "@/modules/programs/program-assignment.repository";
import { programActions } from "@/modules/programs/program.actions";
import { programCostRepository } from "@/modules/programs/program-cost.repository";

const base = {
  id: 1, kode: "K", nama: "Kegiatan", kategori: "Drainase", lokasi: "Desa", periode: "2027",
  operatorPengelolaId: 7 as number | null, operatorPengelola: "Operator 7" as string | null,
  target: 10, targetAwal: 10, targetVolume: 10, realisasi: 5, realisasiVolume: 5,
  pagu: 100, penggunaan: 20, penggunaanBiaya: 20, nilaiKontrak: null, satuan: "Unit",
  status: "SEDANG_DIKERJAKAN", deletedAt: null,
};
const assignment = { id: 2, programId: 1, operatorId: 7, status: "DITUGASKAN" };
const progressInput = { tanggal: "2027-01-01", tahap: "Awal", nilai: 1, satuan: "Unit", keterangan: "Laporan", status: "SEDANG_DIKERJAKAN" as const };
const costInput = { tanggal: "2027-01-01", uraian: "Material", nominal: 10 };

function setup(extra: Record<string, unknown> = {}) {
  const row = { ...base, ...extra };
  const tx = {
    $queryRawUnsafe: vi.fn().mockImplementation(async () => [row]),
    user: { findFirst: vi.fn().mockImplementation(async ({ where }: { where: { id: number; role: { in: string[] } } }) => {
      const role = where.id === 1 ? "ADMIN" : where.id === 8 ? "PIMPINAN" : "OPERATOR";
      return where.role.in.includes(role) ? { id: where.id, nama: `Operator ${where.id}`, role } : null;
    }) },
    program: {
      findFirst: vi.fn().mockImplementation(async () => row), findUnique: vi.fn().mockImplementation(async () => row),
      update: vi.fn().mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({ ...row, ...data })),
      updateMany: vi.fn().mockImplementation(async ({ data }: { data: Record<string, unknown> }) => { Object.assign(row, data); return { count: 1 }; }),
      create: vi.fn().mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({ id: 3, ...data })),
    },
    programAssignment: {
      findMany: vi.fn().mockResolvedValue([assignment]), findUnique: vi.fn().mockResolvedValue(assignment),
      findUniqueOrThrow: vi.fn().mockResolvedValue(assignment),
      create: vi.fn().mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({ id: 3, ...data })),
      update: vi.fn(), updateMany: vi.fn().mockResolvedValue({ count: 1 }), delete: vi.fn().mockResolvedValue(assignment),
    },
    programHistory: { create: vi.fn().mockResolvedValue({ id: 4 }) },
    programProgress: { create: vi.fn().mockResolvedValue({ id: 5 }) },
    programCost: {
      findFirst: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockResolvedValue({ id: 6 }), updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      findUniqueOrThrow: vi.fn().mockResolvedValue({ id: 6, programId: 1, nominal: 10 }), findUnique: vi.fn(),
    },
    auditLog: { create: vi.fn() },
  };
  mocks.transaction.mockImplementation((callback) => callback(tx));
  mocks.locateAssignment.mockResolvedValue(assignment);
  mocks.locateCost.mockResolvedValue({ programId: 1 });
  return { tx, row };
}
beforeEach(() => vi.clearAllMocks());

describe("program mufakat K01 single-owner transaksi", () => {
  it.each([null, 7])("kegiatan yang selesai saat menunggu lock menolak assignment dari owner %s tanpa mutasi", async (operatorPengelolaId) => {
    const { tx, row } = setup({ operatorPengelolaId });
    if (operatorPengelolaId === null) tx.programAssignment.findMany.mockResolvedValue([]);
    tx.$queryRawUnsafe.mockImplementation(async () => {
      row.status = "SELESAI_DIKERJAKAN";
      return [row];
    });
    await expect(programAssignmentRepository.create(1, { operatorId: 9, assignedById: 1, notes: "Rotasi" }))
      .rejects.toMatchObject({ code: "PROGRAM_COMPLETED", status: 409 });
    expect(tx.programAssignment.updateMany).not.toHaveBeenCalled();
    expect(tx.programAssignment.create).not.toHaveBeenCalled();
    expect(tx.program.update).not.toHaveBeenCalled();
    expect(tx.auditLog.create).not.toHaveBeenCalled();
  });
  it("penugasan pertama langsung memberi ownership DITUGASKAN dalam lock program", async () => {
    const { tx } = setup({ operatorPengelolaId: null, operatorPengelola: null });
    tx.programAssignment.findMany.mockResolvedValue([]);
    await expect(programAssignmentRepository.create(1, { operatorId: 9, assignedById: 1 })).resolves.toMatchObject({ status: "DITUGASKAN", operatorId: 9 });
    expect(tx.program.update).toHaveBeenCalledWith({ where: { id: 1, deletedAt: null }, data: { operatorPengelolaId: 9, operatorPengelola: "Operator 9" } });
    expect(tx.$queryRawUnsafe.mock.invocationCallOrder[0]).toBeLessThan(tx.programAssignment.findMany.mock.invocationCallOrder[0]);
  });
  it("reassign memerlukan alasan, tidak melepas owner lama saat validasi gagal", async () => {
    const { tx } = setup();
    await expect(programAssignmentRepository.create(1, { operatorId: 9, assignedById: 1, notes: " " })).rejects.toMatchObject({ code: "ASSIGNMENT_REASON_REQUIRED" });
    expect(tx.programAssignment.updateMany).not.toHaveBeenCalled();
    expect(tx.programAssignment.create).not.toHaveBeenCalled();
  });
  it("Admin mengalihkan penugasan dengan actor lama/baru dan alasan tercatat", async () => {
    const { tx } = setup();
    await programAssignmentRepository.create(1, { operatorId: 9, assignedById: 1, notes: " Rotasi petugas " });
    expect(tx.programAssignment.updateMany).toHaveBeenCalledWith({ where: { id: 2, status: { in: ["DITUGASKAN", "DITERIMA"] } }, data: { status: "DILEPAS", releasedAt: expect.any(Date) } });
    expect(tx.auditLog.create).toHaveBeenCalledWith({ data: expect.objectContaining({ userId: 1, details: { oldOwnerId: 7, newOwnerId: 9, reason: "Rotasi petugas" } }) });
  });
  it("create duplicate owner tidak membuat assignment baru", async () => {
    const { tx } = setup();
    await expect(programAssignmentRepository.create(1, { operatorId: 7, assignedById: 1 })).rejects.toMatchObject({ code: "OPERATOR_ALREADY_ASSIGNED" });
    expect(tx.programAssignment.create).not.toHaveBeenCalled();
  });
  it("konflik data legacy tidak dibersihkan massal", async () => {
    const { tx } = setup();
    tx.programAssignment.findMany.mockResolvedValue([assignment, { ...assignment, id: 3, operatorId: 9 }]);
    await expect(programAssignmentRepository.create(1, { operatorId: 10, assignedById: 1, notes: "Rotasi" })).rejects.toMatchObject({ code: "ASSIGNMENT_CONFLICT" });
    expect(tx.programAssignment.updateMany).not.toHaveBeenCalled();
  });
  it.each(["delete", "release"] as const)("%s owner mengosongkan owner, tidak memilih assignment legacy lain", async (action) => {
    const { tx } = setup();
    tx.programAssignment.findMany.mockResolvedValue([assignment, { ...assignment, id: 3, operatorId: 9 }]);
    if (action === "delete") await programAssignmentRepository.delete(2, 1, 1);
    else await programAssignmentRepository.release(2, 7, false, 1);
    expect(tx.program.update).toHaveBeenCalledWith({ where: { id: 1, deletedAt: null }, data: { operatorPengelolaId: null, operatorPengelola: null } });
    expect(tx.programAssignment.findMany).not.toHaveBeenCalled();
    expect(tx.auditLog.create).toHaveBeenCalledWith({ data: expect.objectContaining({ details: expect.objectContaining({ oldOwnerId: 7, newOwnerId: null }) }) });
  });
  it("menghapus assignment nonowner tidak mengubah owner", async () => {
    const { tx } = setup({ operatorPengelolaId: 9 });
    await programAssignmentRepository.delete(2, 1, 1);
    expect(tx.program.update).not.toHaveBeenCalled();
  });
  it("delete riwayat DILEPAS tidak mencabut owner dari penugasan baru operator yang sama", async () => {
    const { tx } = setup();
    tx.programAssignment.findUnique.mockResolvedValue({ ...assignment, status: "DILEPAS" });
    tx.programAssignment.updateMany.mockResolvedValue({ count: 0 });
    await expect(programAssignmentRepository.delete(2, 1, 1)).rejects.toMatchObject({ code: "INVALID_ASSIGNMENT_STATUS" });
    expect(tx.program.update).not.toHaveBeenCalled();
    expect(tx.programAssignment.delete).not.toHaveBeenCalled();
  });
  it("accept memeriksa assignment dan ownership ulang setelah lock", async () => {
    const { tx } = setup({ operatorPengelolaId: 9 });
    await expect(programAssignmentRepository.accept(2, 7)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(tx.programAssignment.updateMany).not.toHaveBeenCalled();
  });
  it("accept hanya mengubah acknowledgement, bukan memindahkan owner", async () => {
    const { tx } = setup();
    await programAssignmentRepository.accept(2, 7);
    expect(tx.programAssignment.updateMany).toHaveBeenCalledWith({ where: { id: 2, operatorId: 7, status: "DITUGASKAN" }, data: { status: "DITERIMA", acceptedAt: expect.any(Date) } });
    expect(tx.program.update).not.toHaveBeenCalled();
    expect(tx.$queryRawUnsafe.mock.invocationCallOrder[0]).toBeLessThan(tx.programAssignment.findUnique.mock.invocationCallOrder[0]);
  });
  it("Pimpinan tidak mendapat bypass admin dari boolean release", async () => {
    const { tx } = setup();
    await expect(programAssignmentRepository.release(2, 8, true, 1)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(tx.programAssignment.updateMany).not.toHaveBeenCalled();
  });
  it.each(["accept", "delete", "release"] as const)("%s menolak actor nonaktif dan tidak menulis", async (action) => {
    const { tx } = setup(); tx.user.findFirst.mockResolvedValue(null);
    const task = action === "accept" ? programAssignmentRepository.accept(2, 7)
      : action === "delete" ? programAssignmentRepository.delete(2, 1, 1) : programAssignmentRepository.release(2, 7, false, 1);
    await expect(task).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(tx.programAssignment.updateMany).not.toHaveBeenCalled(); expect(tx.programAssignment.delete).not.toHaveBeenCalled();
  });
  it("PATCH owner juga menggunakan sinkronisasi dengan alasan eksplisit", async () => {
    const { tx } = setup();
    await programRepository.update(1, { operatorPengelolaId: 9, assignmentNotes: "Alih tugas" }, 1);
    expect(tx.programAssignment.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ operatorId: 9, assignedById: 1, status: "DITUGASKAN", notes: "Alih tugas" }) }));
    expect(tx.programAssignment.updateMany).toHaveBeenCalledTimes(1);
    expect(tx.program.update.mock.calls.at(-1)?.[0].data).not.toHaveProperty("assignmentNotes");
  });
  it("PATCH owner unchanged tidak membersihkan konflik atau membuat assignment diam-diam", async () => {
    const { tx } = setup();
    await programRepository.update(1, { operatorPengelolaId: 7 }, 1);
    expect(tx.programAssignment.findMany).not.toHaveBeenCalled();
    expect(tx.programAssignment.create).not.toHaveBeenCalled();
  });
  it("claim idempotent mempertahankan DITUGASKAN sampai explicit accept", async () => {
    const { tx } = setup();
    await programRepository.claim(1, 7, "Nama stale", 7);
    expect(tx.programAssignment.create).not.toHaveBeenCalled(); expect(tx.programAssignment.updateMany).not.toHaveBeenCalled();
  });
  it("claim kosong menggunakan conditional update setelah lock dan mencatat DITERIMA", async () => {
    const { tx } = setup({ operatorPengelolaId: null }); tx.programAssignment.findMany.mockResolvedValue([]);
    await programRepository.claim(1, 9, "Nama stale", 9);
    expect(tx.program.updateMany).toHaveBeenCalledWith({ where: { id: 1, deletedAt: null, operatorPengelolaId: null }, data: { operatorPengelolaId: 9, operatorPengelola: "Operator 9" } });
    expect(tx.programAssignment.create).toHaveBeenCalledWith({ data: expect.objectContaining({ operatorId: 9, status: "DITERIMA" }) });
    expect(tx.auditLog.create).toHaveBeenCalledWith({ data: expect.objectContaining({ userId: 9, action: "CLAIM",
      details: { oldOwnerId: null, newOwnerId: 9, reason: "Pengambilan kegiatan oleh operator" } }) });
  });
});

describe("program mufakat A11-A12 locked mutation invariants", () => {
  it("PATCH menggunakan realisasi terkini setelah lock, bukan snapshot service", async () => {
    const { tx } = setup({ realisasi: 9 });
    await expect(programRepository.update(1, { target: 8, targetChangeReason: "Revisi" }, 7)).rejects.toMatchObject({ code: "TARGET_BELOW_REALISASI" });
    expect(tx.program.update).not.toHaveBeenCalled();
  });
  it("PATCH menggunakan penggunaan terkini setelah lock", async () => {
    const { tx } = setup({ penggunaan: 95 });
    await expect(programRepository.update(1, { pagu: 90 }, 7)).rejects.toMatchObject({ code: "PAGU_BELOW_USAGE" });
    expect(tx.program.update).not.toHaveBeenCalled();
  });
  it.each(["patch", "progress", "cost", "complete"] as const)("mantan owner ditolak di transaksi %s", async (action) => {
    const { tx } = setup({ operatorPengelolaId: 9 });
    const task = action === "patch" ? programRepository.update(1, { catatan: "Stale" }, 7)
      : action === "progress" ? programActions.addProgress(1, progressInput, 7, "Stale")
      : action === "cost" ? programActions.addCost(1, costInput, 7, "Stale") : programActions.markComplete(1, 7, "Stale");
    await expect(task).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(tx.program.update).not.toHaveBeenCalled(); expect(tx.programCost.create).not.toHaveBeenCalled(); expect(tx.programHistory.create).not.toHaveBeenCalled();
  });
  it.each(["patch", "progress", "cost", "complete"] as const)("status selesai terkini memblokir %s", async (action) => {
    const { tx } = setup({ status: "SELESAI_DIKERJAKAN" });
    const task = action === "patch" ? programRepository.update(1, { catatan: "Stale" }, 7)
      : action === "progress" ? programActions.addProgress(1, progressInput, 7, "Stale")
      : action === "cost" ? programActions.addCost(1, costInput, 7, "Stale") : programActions.markComplete(1, 7, "Stale");
    await expect(task).rejects.toMatchObject({ code: "PROGRAM_COMPLETED" }); expect(tx.program.update).not.toHaveBeenCalled();
  });
  it("role actor terkini menolak PATCH field admin meski guard awal menggunakan role lama", async () => {
    const { tx } = setup();
    await expect(programRepository.update(1, { operatorPengelolaId: 9, assignmentNotes: "Stale admin" }, 7)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(tx.programAssignment.create).not.toHaveBeenCalled();
  });
  it("revisi target mencatat lama/baru/alasan dan baseline tidak ikut ditimpa", async () => {
    const { tx } = setup();
    await programRepository.update(1, { target: 12, targetChangeReason: "Lingkup bertambah" }, 7);
    expect(tx.program.update).toHaveBeenCalledWith(expect.objectContaining({ data: { target: 12, targetVolume: 12 } }));
    expect(tx.auditLog.create).toHaveBeenCalledWith({ data: expect.objectContaining({ action: "UPDATE_TARGET", userId: 7,
      details: { oldTarget: 10, newTarget: 12, oldBaseline: 10, newBaseline: 10, reason: "Lingkup bertambah" } }) });
    expect(tx.programHistory.create).toHaveBeenCalledWith({ data: expect.objectContaining({ nilai: 0, keterangan: expect.stringContaining("10 → 12") }) });
  });
  const put = { kode: "K", nama: "Kegiatan", kategori: "Drainase", lokasi: "Desa", periode: "2027", satuan: "Unit", target: 10 };
  it.each(["PATCH", "PUT"] as const)("%s menolak target pertama yang berbeda dari dimensi sebelum persistensi", async (method) => {
    const { tx } = setup({ target: 0, targetVolume: 0, targetAwal: 0, realisasi: 0, realisasiVolume: 0, satuan: "m3" });
    const input = { satuan: "m3", panjang: 4, lebarJalan: 3, tinggi: 2, target: 100, targetChangeReason: "Penetapan" };
    const task = method === "PATCH" ? programRepository.update(1, input, 7) : programRepository.upsertByKode({ ...put, ...input }, 1);
    await expect(task).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });
    expect(tx.program.update).not.toHaveBeenCalled();
    expect(tx.programHistory.create).not.toHaveBeenCalled();
    expect(tx.auditLog.create).not.toHaveBeenCalled();
  });
  it.each(["PATCH", "PUT"] as const)("%s menetapkan baseline pertama beserta alias dan riwayatnya", async (method) => {
    const { tx } = setup({ target: 0, targetVolume: 0, targetAwal: 0, realisasi: 0, realisasiVolume: 0, satuan: "m3" });
    const input = { satuan: "m3", panjang: 4, lebarJalan: 3, tinggi: 2, target: 24 };
    if (method === "PATCH") await programRepository.update(1, input, 7);
    else await programRepository.upsertByKode({ ...put, ...input }, 1);
    expect(tx.program.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ target: 24, targetVolume: 24, targetAwal: 24 }) }));
    expect(tx.auditLog.create).toHaveBeenCalledWith({ data: expect.objectContaining({ action: "UPDATE_TARGET", details: expect.objectContaining({ oldTarget: 0, newTarget: 24, oldBaseline: 0, newBaseline: 24 }) }) });
  });
  it.each([
    ["PATCH", 0], ["PUT", 0], ["PATCH", 0.0004], ["PUT", 0.0004],
  ] as const)("%s menolak revisi target positif ke %s walau realisasi nol", async (method, target) => {
    const { tx } = setup({ realisasi: 0, realisasiVolume: 0 });
    const input = { target, targetChangeReason: "Koreksi" };
    const task = method === "PATCH" ? programRepository.update(1, input, 7) : programRepository.upsertByKode({ ...put, ...input }, 1);
    await expect(task).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });
    expect(tx.program.update).not.toHaveBeenCalled();
    expect(tx.programHistory.create).not.toHaveBeenCalled();
    expect(tx.auditLog.create).not.toHaveBeenCalled();
  });
  it("PUT existing mendapat lock sebelum read dan menjaga semua nilai yang omitted", async () => {
    const { tx } = setup(); await programRepository.upsertByKode(put, 1);
    expect(tx.$queryRawUnsafe.mock.invocationCallOrder[0]).toBeLessThan(tx.program.findFirst.mock.invocationCallOrder[0]);
    const data = tx.program.update.mock.calls[0][0].data;
    for (const field of ["targetAwal", "pagu", "nilaiKontrak", "operatorPengelolaId", "realisasi", "penggunaan"]) expect(data).not.toHaveProperty(field);
    expect(data).toHaveProperty("targetVolume", 10);
  });
  it.each([{ target: 0 }, { pagu: 19 }, { satuan: "m2" }])("PUT existing memeriksa invariant %j", async (patch) => {
    const { tx } = setup();
    await expect(programRepository.upsertByKode({ ...put, ...patch, targetChangeReason: "Revisi" }, 1)).rejects.toMatchObject({ status: 400 });
    expect(tx.program.update).not.toHaveBeenCalled();
  });
  it("PUT owner berbeda ditolak, diarahkan ke alih tugas tercatat", async () => {
    const { tx } = setup();
    await expect(programRepository.upsertByKode({ ...put, operatorPengelolaId: 9 }, 1)).rejects.toMatchObject({ code: "USE_PROGRAM_UPDATE" });
    expect(tx.programAssignment.create).not.toHaveBeenCalled();
  });
  it("soft-delete kegiatan hanya menandai Program, tidak mereset konversi atau menghapus riwayat", async () => {
    const { tx } = setup(); await programRepository.delete(1, 1);
    expect(tx.program.update).toHaveBeenCalledExactlyOnceWith({ where: { id: 1, deletedAt: null }, data: { deletedAt: expect.any(Date), deletedById: 1 }, select: { id: true, deletedAt: true } });
    expect(tx.programAssignment.delete).not.toHaveBeenCalled(); expect(tx.programHistory.create).not.toHaveBeenCalled();
  });
});

describe("program mufakat progres immediate, biaya dan complete", () => {
  it.each(["progress", "complete"] as const)("target nol memblokir %s tanpa penulisan", async (action) => {
    const { tx } = setup({ target: 0, realisasi: 0 });
    await expect(action === "progress" ? programActions.addProgress(1, progressInput, 7, "Operator") : programActions.markComplete(1, 7, "Operator"))
      .rejects.toMatchObject({ code: "TARGET_BELUM_DITETAPKAN" });
    expect(tx.programHistory.create).not.toHaveBeenCalled();
  });
  it("satuan progres wajib sama satuan kegiatan", async () => {
    const { tx } = setup();
    await expect(programActions.addProgress(1, { ...progressInput, satuan: "m3" }, 7, "Operator")).rejects.toMatchObject({ status: 400 });
    expect(tx.programProgress.create).not.toHaveBeenCalled();
  });
  it("progres tetap langsung tercatat dan alias realisasi sinkron", async () => {
    const { tx } = setup({ realisasiVolume: 3 }); await programActions.addProgress(1, progressInput, 7, "Nama stale");
    expect(tx.program.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ realisasi: 6, realisasiVolume: 6 }) }));
    expect(tx.programProgress.create).toHaveBeenCalledWith({ data: expect.objectContaining({ status: "DIVERIFIKASI" }) });
    expect(tx.programHistory.create).toHaveBeenCalledWith({ data: expect.objectContaining({ penginput: "Operator 7" }) });
  });
  it("capaian pecahan memakai presisi DB tiga desimal, bukan error floating point", async () => {
    const { tx } = setup({ target: 0.3, realisasi: 0.1, realisasiVolume: 0.1 });
    await programActions.addProgress(1, { ...progressInput, nilai: 0.2 }, 7, "Operator");
    expect(tx.program.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ realisasi: 0.3, realisasiVolume: 0.3 }) }));
  });
  it("biaya pagu nol ditolak sejak pengajuan", async () => {
    const { tx } = setup({ pagu: 0 });
    await expect(programActions.addCost(1, costInput, 7, "Operator")).rejects.toMatchObject({ code: "PAGU_BELUM_DITETAPKAN" });
    expect(tx.programCost.create).not.toHaveBeenCalled();
  });
  it("biaya diajukan tidak menambah penggunaan sebelum disetujui", async () => {
    const { tx } = setup(); await programActions.addCost(1, costInput, 7, "Operator");
    expect(tx.programCost.create).toHaveBeenCalledOnce(); expect(tx.program.update).not.toHaveBeenCalled();
  });
  it("complete tetap menggunakan seluruh pagu setelah target tercapai", async () => {
    const { tx } = setup({ realisasi: 10 }); await programActions.markComplete(1, 7, "Operator");
    expect(tx.program.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: "SELESAI_DIKERJAKAN", penggunaan: 100, penggunaanBiaya: 100 }) }));
  });
  it("cost approval mengunci program sebelum transisi biaya lalu memeriksa penggunaan terkini", async () => {
    const { tx } = setup({ penggunaan: 95 });
    await expect(programCostRepository.verify(6, "APPROVED", 1)).rejects.toMatchObject({ code: "COST_EXCEEDS_BUDGET" });
    expect(tx.$queryRawUnsafe.mock.invocationCallOrder[0]).toBeLessThan(tx.programCost.updateMany.mock.invocationCallOrder[0]);
    expect(tx.program.update).not.toHaveBeenCalled();
  });
});

it.each(["accept", "delete", "release", "update"] as const)("arsip menolak %s", async (action) => {
  const { tx } = setup({ status: "SELESAI_DIKERJAKAN" });
  const task = action === "accept" ? programAssignmentRepository.accept(2, 7, 1)
    : action === "delete" ? programAssignmentRepository.delete(2, 1, 1)
    : action === "update" ? programAssignmentRepository.update(2, { notes: "edit" }, 1, 1)
    : programAssignmentRepository.release(2, 7, false, 1);
  await expect(task).rejects.toMatchObject({ code: "PROGRAM_COMPLETED" });
  expect(tx.programAssignment.updateMany).not.toHaveBeenCalled();
  expect(tx.program.update).not.toHaveBeenCalled();
});

it("hapus mempertahankan riwayat penugasan", async () => {
  const { tx } = setup();
  await programAssignmentRepository.delete(2, 1, 1);
  expect(tx.programAssignment.delete).not.toHaveBeenCalled();
  expect(tx.programAssignment.updateMany).toHaveBeenCalledWith(expect.objectContaining({
    data: { status: "DILEPAS", releasedAt: expect.any(Date) },
  }));
});

it("menahan penyelesaian sampai semua biaya diproses", async () => {
  const { tx } = setup({ realisasi: 10 });
  tx.programCost.findFirst.mockResolvedValue({ id: 6 });
  await expect(programActions.markComplete(1, 7, "Operator")).rejects.toMatchObject({ code: "PENDING_COSTS" });
  expect(tx.programCost.findFirst).toHaveBeenCalledWith({ where: { programId: 1, status: "DIAJUKAN" }, select: { id: true } });
  expect(tx.program.update).not.toHaveBeenCalled();
  expect(tx.programHistory.create).not.toHaveBeenCalled();
});

it.each([0, 24])("PATCH penugasan pertama tanpa alasan untuk target %i", async (target) => {
  const { tx } = setup({ operatorPengelolaId: null, operatorPengelola: null, target, targetAwal: target, realisasi: 0 });
  tx.programAssignment.findMany.mockResolvedValue([]);
  await programRepository.update(1, { operatorPengelolaId: 7 }, 1);
  expect(mocks.transaction).toHaveBeenCalledWith(expect.any(Function), { timeout: 10_000 });
  expect(tx.program.update.mock.calls.at(-1)?.[0]).not.toHaveProperty("include.histories");
  expect(tx.program.update.mock.calls.at(-1)?.[0]).not.toHaveProperty("include.costs");
  expect(tx.programAssignment.create).toHaveBeenCalledOnce();
  expect(tx.programAssignment.create).toHaveBeenCalledWith(expect.objectContaining({
    data: expect.objectContaining({ programId: 1, operatorId: 7, assignedById: 1, status: "DITUGASKAN", notes: null }),
  }));
  expect(tx.program.update).toHaveBeenCalledWith(expect.objectContaining({
    data: { operatorPengelolaId: 7, operatorPengelola: "Operator 7" },
  }));
  expect(tx.programAssignment.updateMany).not.toHaveBeenCalled();
});
