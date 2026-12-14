import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ owned: vi.fn(), transaction: vi.fn(), update: vi.fn(), revoke: vi.fn(), lock: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: {
  $transaction: mocks.transaction, user: { update: mocks.update }, session: { deleteMany: mocks.revoke },
} }));

import { userRepository } from "@/modules/users/user.repository";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.lock.mockResolvedValue([{ id: 1 }]);
  mocks.update.mockResolvedValue({ id: 1, nama: "Admin fixture" });
  const tx = { program: { findFirst: mocks.owned }, $queryRawUnsafe: mocks.lock, user: { update: mocks.update }, session: { deleteMany: mocks.revoke } };
  mocks.transaction.mockImplementation((input) => typeof input === "function" ? input(tx) : Promise.all(input));
});

describe("A10 perlindungan Admin terakhir", () => {
  it("menolak penurunan role Admin aktif terakhir tanpa menulis user", async () => {
    await expect(userRepository.update(1, { role: "Operator" })).rejects.toMatchObject({ code: "FORBIDDEN", status: 403 });
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("menolak penghapusan Admin terakhir di dalam transaksi yang sama", async () => {
    await expect(userRepository.delete(1)).rejects.toMatchObject({ status: 403 });
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("mengizinkan demotion jika Admin aktif lain tersedia", async () => {
    mocks.lock.mockResolvedValue([{ id: 1 }, { id: 2 }]);
    await userRepository.update(1, { role: "Pimpinan" });
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ data: { role: "PIMPINAN" } }));
    expect(mocks.lock.mock.invocationCallOrder[0]).toBeLessThan(mocks.update.mock.invocationCallOrder[0]);
  });

  it("mengizinkan perubahan user non-Admin walau hanya ada satu Admin", async () => {
    await userRepository.update(3, { role: "Operator" });
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 3 } }));
  });

  it("reset password tetap mencabut semua sesi (A04)", async () => {
    await userRepository.update(1, { password: "fixture-hash-only" });
    expect(mocks.revoke).toHaveBeenCalledWith({ where: { userId: 1 } });
    expect(mocks.transaction).toHaveBeenCalledOnce();
  });

  it("update profil dan mempertahankan role Admin tidak mencabut sesi", async () => {
    await userRepository.update(1, { nama: "Nama baru", role: "Admin" });
    expect(mocks.revoke).not.toHaveBeenCalled();
expect(mocks.lock).toHaveBeenCalledWith(expect.stringContaining("WHERE id = ? FOR UPDATE"), 1);
  });
});

it.each(["delete", "Admin", "Pimpinan"] as const)("menolak %s saat operator masih bertugas", async (action) => {
  mocks.owned.mockResolvedValueOnce({ nama: "Jalan A" });
  const task = action === "delete" ? userRepository.delete(7) : userRepository.update(7, { role: action });
  await expect(task).rejects.toMatchObject({ code: "ACTIVE_PROGRAM_OWNER" });
  expect(mocks.owned).toHaveBeenCalledWith(expect.objectContaining({
    where: { operatorPengelolaId: 7, deletedAt: null, status: { not: "SELESAI_DIKERJAKAN" } },
  }));
  expect(mocks.update).not.toHaveBeenCalled();
});
