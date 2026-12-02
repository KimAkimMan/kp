import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthenticatedUser } from "@/modules/auth/auth.types";

const mocks = vi.hoisted(() => ({
  findProgram: vi.fn(), complete: vi.fn(), presign: vi.fn(), lock: vi.fn(),
  current: vi.fn(), actor: vi.fn(), findMany: vi.fn(), create: vi.fn(), deleteMany: vi.fn(),
}));
vi.mock("@/modules/programs/program.repository", () => ({ programRepository: { findById: mocks.findProgram } }));
vi.mock("@/modules/programs/program-progress.repository", () => ({ programProgressRepository: {} }));
vi.mock("@/modules/storage/direct-upload.service", () => ({
  completeDirectUpload: mocks.complete, presignDirectUpload: mocks.presign, presignDownload: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({ prisma: {
  $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn({
    $queryRawUnsafe: mocks.lock, program: { findFirst: mocks.current }, user: { findFirst: mocks.actor },
    programProgress: { findMany: mocks.findMany, create: mocks.create, deleteMany: mocks.deleteMany },
  }),
  programProgress: { deleteMany: mocks.deleteMany },
} }));
import { programProgressService } from "@/modules/programs/program-progress.service";

const user = { id: 7, role: "OPERATOR", nama: "Penguji" } as AuthenticatedUser;
const input = { storageKey: "progress/1/photos/7/fixture.jpg", originalName: "foto.jpg", mimeType: "image/jpeg", fileSize: 10 };
beforeEach(() => {
  vi.clearAllMocks();
  const program = { id: 1, operatorPengelolaId: 7, satuan: "m3", status: "BELUM_DIKERJAKAN" };
  mocks.findProgram.mockResolvedValue(program);
  mocks.current.mockResolvedValue(program);
  mocks.actor.mockResolvedValue({ id: 7, role: "OPERATOR", nama: "Penguji" });
  mocks.findMany.mockResolvedValue([]);
  mocks.complete.mockResolvedValue(input);
  mocks.create.mockResolvedValue({ id: 1 });
  mocks.deleteMany.mockResolvedValue({ count: 1 });
});

describe("A18 upload completion idempotency", () => {
  it("creates one draft for sequential retries under the program lock", async () => {
    mocks.create.mockImplementation(async ({ data }) => {
      mocks.findMany.mockResolvedValue([data]);
      return data;
    });
    const first = await programProgressService.completeDirect(1, input, user);
    expect(await programProgressService.completeDirect(1, input, user)).toEqual(first);
    expect(mocks.create).toHaveBeenCalledOnce();
    expect(mocks.lock).toHaveBeenCalledTimes(2);
    expect(mocks.complete).toHaveBeenCalledWith("progress/1/photos/7", input, "image");
  });
  it("does not create another draft after the key is promoted into a multi-photo report", async () => {
    mocks.findMany.mockResolvedValue([{ storageKey: `progress/1/photos/7/other.jpg,${input.storageKey}`, originalName: "lain.jpg,asli.jpg", reportedById: 7 }]);
    expect(await programProgressService.completeDirect(1, input, user)).toEqual({ storageKey: input.storageKey, originalName: "asli.jpg" });
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("does not confuse a key substring with an already persisted object", async () => {
    mocks.findMany.mockResolvedValue([{ storageKey: `${input.storageKey}.extra`, originalName: "lain.jpg", reportedById: 7 }]);
    await programProgressService.completeDirect(1, input, user);
    expect(mocks.create).toHaveBeenCalledOnce();
  });
  it("rejects a key claimed by another uploader", async () => {
    mocks.findMany.mockResolvedValue([{ storageKey: input.storageKey, reportedById: 99 }]);
    await expect(programProgressService.completeDirect(1, input, user)).rejects.toMatchObject({ code: "UPLOAD_CONFLICT" });
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("fails closed on legacy duplicate evidence instead of adding another row", async () => {
    mocks.findMany.mockResolvedValue(Array.from({ length: 2 }, () => ({ storageKey: input.storageKey, reportedById: 7 })));
    await expect(programProgressService.completeDirect(1, input, user)).rejects.toMatchObject({ code: "UPLOAD_CONFLICT" });
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("rechecks ownership after locking", async () => {
    mocks.current.mockResolvedValue({ operatorPengelolaId: 99 });
    await expect(programProgressService.completeDirect(1, input, user)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("rejects a program completed while upload verification was pending", async () => {
    mocks.current.mockResolvedValue({ operatorPengelolaId: 7, status: "SELESAI_DIKERJAKAN" });
    await expect(programProgressService.completeDirect(1, input, user)).rejects.toMatchObject({ code: "PROGRAM_COMPLETED" });
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("does not persist metadata when storage validation fails", async () => {
    mocks.complete.mockRejectedValue(new Error("Key asing"));
    await expect(programProgressService.completeDirect(1, input, user)).rejects.toThrow("Key asing");
    expect(mocks.lock).not.toHaveBeenCalled();
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("scopes presign to the current uploader", async () => {
    await programProgressService.presignDirect(1, input, user);
    expect(mocks.presign).toHaveBeenCalledWith("progress/1/photos/7", input, "image");
  });
  it("discard only removes the caller's unsubmitted drafts", async () => {
    await programProgressService.discardDrafts(1, [input.storageKey], user);
    expect(mocks.deleteMany).toHaveBeenCalledWith({ where: { programId: 1, reportedById: 7, status: "DRAFT", storageKey: { in: [input.storageKey] } } });
  });
});
