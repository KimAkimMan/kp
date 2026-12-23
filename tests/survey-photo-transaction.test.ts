import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  lock: vi.fn(), read: vi.fn(), update: vi.fn(), find: vi.fn(), create: vi.fn(),
  remove: vi.fn(), count: vi.fn(), audit: vi.fn(), storageDelete: vi.fn(), post: vi.fn(),
}));
vi.mock("@/lib/prisma", () => {
  const tx = {
    $queryRawUnsafe: db.lock,
    fieldSurvey: { findFirst: db.read, update: db.update },
    surveyPhoto: { findFirst: db.find, findUnique: db.find, create: db.create, delete: db.remove, count: db.count },
    auditLog: { create: db.audit },
  };
  return { prisma: { ...tx, $transaction: async (run: (transaction: typeof tx) => unknown) => run(tx) } };
});
vi.mock("@/lib/storage", () => ({ getStorage: () => ({ delete: db.storageDelete }) }));
vi.mock("@/lib/api/client", () => ({ apiClient: { post: db.post } }));

import { surveyPhotoRepository } from "@/modules/surveys/survey-photo.repository";
import { surveyApi } from "@/modules/surveys/survey.client";

const photo = { surveyId: "s1", storageKey: "surveys/s1/photos/bukti.png", uploadedById: 7,
  originalName: "bukti.png", fileSize: 4, mimeType: "image/png" };
const version = new Date("2026-12-23T00:00:00.000Z");

beforeEach(() => {
  vi.resetAllMocks();
  db.read.mockResolvedValue({ updatedAt: version, status: "DRAFT", fotoUrl: null });
});
afterEach(() => vi.unstubAllGlobals());

describe("survey evidence", () => {
  it("saves the indicator and version only once on retried upload completion", async () => {
    const saved = { ...photo, id: "p1" };
    db.find.mockResolvedValueOnce(null).mockResolvedValueOnce(saved);
    db.create.mockResolvedValueOnce(saved);
    for (let i = 0; i < 2; i++) {
      await expect(surveyPhotoRepository.addDirectPhoto(photo)).resolves.toEqual(saved);
    }
    expect(db.lock.mock.invocationCallOrder[0]).toBeLessThan(db.read.mock.invocationCallOrder[0]);
    expect(db.create).toHaveBeenCalledTimes(1);
    expect(db.update).toHaveBeenCalledExactlyOnceWith({ where: { id: "s1" }, data: { foto: true, updatedAt: expect.any(Date) } });
    expect(db.update.mock.calls[0][0].data.updatedAt.getTime()).toBeGreaterThan(version.getTime());
  });

  it.each([0, 1])("counts the %i remaining attachment(s) after removing evidence", async count => {
    db.find.mockResolvedValue({ ...photo, id: "p1" });
    db.count.mockResolvedValue(count);
    await surveyPhotoRepository.deletePhoto("p1", 7);
    expect(db.update).toHaveBeenCalledWith({ where: { id: "s1" }, data: { foto: count > 0, updatedAt: expect.any(Date) } });
    expect(db.update.mock.invocationCallOrder[0]).toBeLessThan(db.storageDelete.mock.invocationCallOrder[0]);
  });

  it("retains the stored object if deleting metadata fails", async () => {
    db.find.mockResolvedValue({ ...photo, id: "p1" });
    db.remove.mockRejectedValue(new Error("offline"));
    await expect(surveyPhotoRepository.deletePhoto("p1", 7)).rejects.toThrow("offline");
    expect(db.storageDelete).not.toHaveBeenCalled();
  });

  it("resends only completion after a successful PUT and lost response", async () => {
    const put = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", put);
    const file = new File(["foto"], photo.originalName, { type: photo.mimeType });
    db.post.mockResolvedValueOnce({ data: { uploadUrl: "mock-upload", storageKey: photo.storageKey } })
      .mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ data: photo });
    await expect(surveyApi.uploadPhoto("s1", file)).rejects.toThrow("offline");
    await expect(surveyApi.uploadPhoto("s1", file)).resolves.toEqual({ data: photo });
    expect(put).toHaveBeenCalledTimes(1);
    expect(db.post.mock.calls[1]).toEqual(db.post.mock.calls[2]);
  });
});
