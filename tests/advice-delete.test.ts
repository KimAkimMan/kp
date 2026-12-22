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
