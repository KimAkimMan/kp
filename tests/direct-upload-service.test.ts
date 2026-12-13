import { beforeEach, describe, expect, it, vi } from "vitest";

const storage = vi.hoisted(() => ({
  getPresignedUploadUrl: vi.fn(async ({ key }: { key: string }) => ({ uploadUrl: "https://upload.test", key })),
  getPresignedDownloadUrl: vi.fn(async ({ key }: { key: string }) => ({ downloadUrl: "https://download.test", key })),
  head: vi.fn(async () => ({ size: 12, contentType: "image/jpeg" })),
}));

vi.mock("@/lib/storage", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/storage")>();
  return { ...actual, getStorage: () => storage };
});

import {
  completeDirectUpload,
  presignDirectUpload,
  presignDownload,
} from "@/modules/storage/direct-upload.service";

const image = { originalName: "photo.JPG", mimeType: "image/jpeg", fileSize: 12 };

beforeEach(() => {
  vi.clearAllMocks();
  storage.getPresignedUploadUrl.mockResolvedValue({ uploadUrl: "https://upload.test", key: "key" });
  storage.getPresignedDownloadUrl.mockResolvedValue({ downloadUrl: "https://download.test", key: "key" });
  storage.head.mockResolvedValue({ size: 12, contentType: "image/jpeg" });
});

describe("direct upload service", () => {
  it("creates a scoped presigned upload for validated images", async () => {
    const result = await presignDirectUpload("surveys/s-1", image, "image");

    expect(result.uploadUrl).toBe("https://upload.test");
    expect(result.storageKey).toMatch(/^surveys\/s-1\/\d+_[a-z0-9]+_[a-f0-9-]+\.jpg$/);
    expect(result).toMatchObject({ contentType: "image/jpeg", expiresInSeconds: 900 });
    expect(storage.getPresignedUploadUrl).toHaveBeenCalledWith({
      key: result.storageKey,
      contentType: "image/jpeg",
      expiresInSeconds: 900,
    });
  });

  it("rejects invalid file sizes before requesting a presigned URL", async () => {
    await expect(presignDirectUpload("surveys/s-1", { ...image, fileSize: 0 }, "image"))
      .rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });
    await expect(presignDirectUpload("surveys/s-1", { ...image, fileSize: 1.5 }, "image"))
      .rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });
    expect(storage.getPresignedUploadUrl).not.toHaveBeenCalled();
  });

  it("verifies upload scope and stored metadata before accepting completion", async () => {
    const upload = { ...image, storageKey: "surveys/s-1/photo.jpg" };
    await expect(completeDirectUpload("surveys/s-1", upload, "image")).resolves.toEqual(upload);
    expect(storage.head).toHaveBeenCalledWith(upload.storageKey);

    await expect(completeDirectUpload("surveys/s-1", { ...upload, storageKey: "surveys/s-2/photo.jpg" }, "image"))
      .rejects.toMatchObject({ code: "INVALID_STORAGE_KEY", status: 400 });
    await expect(completeDirectUpload("surveys/s-1", { ...upload, storageKey: "surveys/s-1/../photo.jpg" }, "image"))
      .rejects.toMatchObject({ code: "INVALID_STORAGE_KEY", status: 400 });

    storage.head.mockResolvedValueOnce({ size: 10, contentType: "image/jpeg" });
    await expect(completeDirectUpload("surveys/s-1", upload, "image"))
      .rejects.toMatchObject({ code: "UPLOAD_SIZE_MISMATCH", status: 409 });
    storage.head.mockResolvedValueOnce({ size: 12, contentType: "image/png" });
    await expect(completeDirectUpload("surveys/s-1", upload, "image"))
      .rejects.toMatchObject({ code: "UPLOAD_TYPE_MISMATCH", status: 409 });
  });

  it("maps missing stored objects and sanitizes download filenames", async () => {
    storage.head.mockRejectedValueOnce(new Error("not found"));
    await expect(completeDirectUpload("surveys/s-1", { ...image, storageKey: "surveys/s-1/photo.jpg" }, "image"))
      .rejects.toMatchObject({ code: "UPLOAD_NOT_FOUND", status: 409 });

    await presignDownload("private/file.pdf", 'report"\r\n.pdf', "application/pdf", "attachment");
    expect(storage.getPresignedDownloadUrl).toHaveBeenCalledWith(expect.objectContaining({
      key: "private/file.pdf",
      contentType: "application/pdf",
      contentDisposition: expect.stringContaining('filename="report___.pdf"'),
    }));
  });
});
