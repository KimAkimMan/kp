import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ transaction: vi.fn(), lock: vi.fn(), account: vi.fn(), create: vi.fn(), update: vi.fn(), revoke: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { $transaction: m.transaction } }));
import { authRepository } from "@/modules/auth/auth.repository";
import { userRepository } from "@/modules/users/user.repository";

beforeEach(() => {
  vi.resetAllMocks();
  m.lock.mockResolvedValue([{ id: 7 }]);
  m.account.mockResolvedValue({ id: 7 });
  m.create.mockResolvedValue({ id: "session" });
  m.update.mockResolvedValue({ id: 7 });
  m.transaction.mockImplementation((fn) => fn({
    $queryRawUnsafe: m.lock, user: { findFirst: m.account, update: m.update },
    session: { create: m.create, deleteMany: m.revoke },
  }));
});
const session = { id: "new-session", userId: 7, tokenHash: "fixture-token-hash", expiresAt: new Date(0) };

describe("A04 password/session atomicity (mock contract, not MariaDB concurrency proof)", () => {
  it("rechecks credentials under User lock before creating a login session", async () => {
    await authRepository.createUserSession(session, "verified-old-hash");
    expect(m.lock).toHaveBeenCalledWith(expect.stringContaining("FOR UPDATE"), 7);
    expect(m.account).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 7, passwordHash: "verified-old-hash", isActive: true, deletedAt: null } }));
    expect(m.create).toHaveBeenCalledWith(expect.objectContaining({ data: session }));
    expect(m.lock.mock.invocationCallOrder[0]).toBeLessThan(m.account.mock.invocationCallOrder[0]);
    expect(m.account.mock.invocationCallOrder[0]).toBeLessThan(m.create.mock.invocationCallOrder[0]);
  });
  it("refuses a session if admin reset changed the verified credentials", async () => {
    m.account.mockResolvedValue(null);
    await expect(authRepository.createUserSession(session, "stale-hash")).rejects.toMatchObject({ status: 401 });
    expect(m.create).not.toHaveBeenCalled();
  });
  it("updates own password and revokes other sessions in one transaction", async () => {
    await authRepository.updatePassword(7, "new-hash", "verified-old-hash", "keep-session");
    expect(m.transaction).toHaveBeenCalledOnce();
    expect(m.update).toHaveBeenCalledWith(expect.objectContaining({ data: { passwordHash: "new-hash" } }));
    expect(m.revoke).toHaveBeenCalledWith({ where: { userId: 7, id: { not: "keep-session" } } });
    expect(m.update.mock.invocationCallOrder[0]).toBeLessThan(m.revoke.mock.invocationCallOrder[0]);
  });
  it("does not overwrite a concurrent admin reset with stale current password", async () => {
    m.account.mockResolvedValue(null);
    await expect(authRepository.updatePassword(7, "new-hash", "stale-hash", "session")).rejects.toMatchObject({ status: 401 });
    expect(m.update).not.toHaveBeenCalled();
    expect(m.revoke).not.toHaveBeenCalled();
  });
  it("propagates revoke failure so the transaction rolls back, rather than declaring success", async () => {
    m.revoke.mockRejectedValue(new Error("revoke failed"));
    await expect(authRepository.updatePassword(7, "new-hash", "old-hash", "session")).rejects.toThrow("revoke failed");
  });
  it("admin reset updates hash and revokes ALL sessions in one transaction", async () => {
    await userRepository.update(7, { password: "new-hash" });
    expect(m.transaction).toHaveBeenCalledOnce();
    expect(m.revoke).toHaveBeenCalledWith({ where: { userId: 7 } });
  });
});

describe("A10 last admin locking contract", () => {
  it.each(["Operator", "Pimpinan"] as const)("denies last-admin demotion to %s", async (role) => {
    await expect(userRepository.update(7, { role })).rejects.toMatchObject({ status: 403 });
    expect(m.update).not.toHaveBeenCalled();
  });
  it("denies last-admin deactivation/deletion before mutation", async () => {
    await expect(userRepository.delete(7)).rejects.toMatchObject({ status: 403 });
    expect(m.update).not.toHaveBeenCalled();
  });
  it("locks the full active-admin set, not just the target or a stale count", async () => {
    m.lock.mockResolvedValue([{ id: 7 }, { id: 8 }]);
    await userRepository.update(7, { role: "Operator" });
    expect(m.lock).toHaveBeenCalledWith("SELECT id FROM `User` WHERE role = ? AND isActive = true AND deletedAt IS NULL ORDER BY id FOR UPDATE", "Admin");
    expect(m.lock.mock.invocationCallOrder[0]).toBeLessThan(m.update.mock.invocationCallOrder[0]);
  });
  it("never writes when the locking query fails/deadlocks", async () => {
    m.lock.mockRejectedValue(new Error("deadlock fixture"));
    await expect(userRepository.delete(7)).rejects.toThrow("deadlock fixture");
    expect(m.update).not.toHaveBeenCalled();
  });
});
