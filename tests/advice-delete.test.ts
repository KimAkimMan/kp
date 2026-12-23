import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthenticatedUser } from "@/modules/auth/auth.types";
import { adviceService } from "@/modules/advice/advice.service";

const db = vi.hoisted(() => ({
  find: vi.fn(), remove: vi.fn(), audit: vi.fn(), transaction: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    adviceRecord: { findUnique: db.find, delete: db.remove },
    auditLog: { create: db.audit },
    $transaction: db.transaction,
  },
}));

const leader: AuthenticatedUser = {
  id: 9, role: "PIMPINAN", nama: "Pimpinan", email: "pimpinan@example.test",
  sessionId: "test", createdAt: new Date(), updatedAt: new Date(),
};

describe("deleting an advice record", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    db.find.mockResolvedValue({ id: "msg", pimpinanId: 8 });
    db.remove.mockResolvedValue({ id: "msg" });
    db.audit.mockResolvedValue({ id: "log" });
    db.transaction.mockImplementation((queries: Promise<unknown>[]) => Promise.all(queries));
  });

  it.each(["ADMIN", "OPERATOR"] as const)("denies %s before reading or deleting a record", async role => {
    await expect(adviceService.remove("msg", { ...leader, role })).rejects.toMatchObject({
      code: "FORBIDDEN", status: 403,
    });
    expect(db.find).not.toHaveBeenCalled();
    expect(db.remove).not.toHaveBeenCalled();
    expect(db.audit).not.toHaveBeenCalled();
  });

  it("deletes only the selected record and logs the acting Pimpinan in one transaction", async () => {
    await expect(adviceService.remove("msg", leader)).resolves.toEqual({ id: "msg" });
    expect(db.remove).toHaveBeenCalledWith({ where: { id: "msg" }, select: { id: true } });
    expect(db.audit).toHaveBeenCalledWith(expect.objectContaining({
      data: { action: "DELETE", entity: "AdviceRecord", entityId: "msg", userId: leader.id, details: {} },
    }));
    expect(db.transaction).toHaveBeenCalledWith([db.remove.mock.results[0].value, db.audit.mock.results[0].value]);
  });

  it("returns 404 without recording a second deletion", async () => {
    db.find.mockResolvedValueOnce(null);
    await expect(adviceService.remove("gone", leader)).rejects.toMatchObject({
      code: "ADVICE_NOT_FOUND", status: 404,
    });
    expect(db.transaction).not.toHaveBeenCalled();
    expect(db.audit).not.toHaveBeenCalled();
  });

  it("propagates a failed transaction instead of reporting success", async () => {
    db.transaction.mockRejectedValueOnce(new Error("transaction failed"));
    await expect(adviceService.remove("msg", leader)).rejects.toThrow("transaction failed");
  });
});

describe("binding advice to the active assignment", () => {
  const message = {
    idKegiatan: 3, namaKegiatan: "Nama lama", pimpinanId: leader.id, identitasPimpinan: leader.nama,
    operatorPenerima: "Nama lama", isi: "Periksa lokasi",
  };
  function setup(operatorPengelolaId: number | null) {
    const tx = {
      $queryRawUnsafe: vi.fn().mockResolvedValue([{ id: operatorPengelolaId }]),
      program: { findFirst: vi.fn().mockResolvedValue({ id: 3, nama: "Jalan desa", operatorPengelolaId }) },
      user: { findFirst: vi.fn().mockResolvedValue({ id: 7, nama: "Petugas A", role: "OPERATOR" }) },
      adviceRecord: { create: vi.fn().mockImplementation(({ data }) => data) },
    };
    db.transaction.mockImplementation((fn) => fn(tx));
    return tx;
  }
  it.each([[null, "PROGRAM_UNASSIGNED"], [8, "ASSIGNMENT_CHANGED"]] as const)("blocks outdated recipients when the current owner is %s", async (owner, code) => {
    const tx = setup(owner);
    await expect(adviceService.create({ ...message, operatorId: 7 })).rejects.toMatchObject({ code, status: 409 });
    expect(tx.adviceRecord.create).not.toHaveBeenCalled();
  });
  it("stops a send to an inactive account", async () => {
    const tx = setup(7);
    tx.user.findFirst.mockResolvedValue(null);
    await expect(adviceService.create(message)).rejects.toMatchObject({ status: 403 });
    expect(tx.adviceRecord.create).not.toHaveBeenCalled();
  });
  it("resolves the recipient and activity names in the assignment transaction", async () => {
    const tx = setup(7);
    await expect(adviceService.create(message)).resolves.toMatchObject({
      operatorId: 7, operatorPenerima: "Petugas A", namaKegiatan: "Jalan desa",
    });
    expect(tx.$queryRawUnsafe).toHaveBeenCalledWith(expect.stringContaining("FOR UPDATE"), 3);
  });
});
