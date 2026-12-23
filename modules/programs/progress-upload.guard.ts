import type { Prisma } from "@/generated/prisma/client";
import { ApiError } from "@/lib/http/api-error";
import { ALLOWED_IMAGE_TYPES, getStorage } from "@/lib/storage";

/** Draft hanya dibuat completeDirect setelah objek storage diverifikasi. */
export async function resolveProgressUploads(
  tx: Prisma.TransactionClient,
  programId: number,
  userId: number,
  storageKey?: string | null,
) {
  if (storageKey == null || storageKey === "") return [];
  const keys = storageKey.split(",").map((key) => key.trim());
  if (keys.length > 3 || storageKey.length > 512 ||
      keys.some((key) => !key.startsWith(`progress/${programId}/photos/`) || key.includes("..")) ||
      new Set(keys).size !== keys.length) {
    throw new ApiError("INVALID_PROGRESS_UPLOAD", "Referensi foto progres tidak valid untuk kegiatan ini.", 400);
  }
  const drafts = await tx.programProgress.findMany({
    where: { programId, reportedById: userId, status: "DRAFT", storageKey: { in: keys } },
    select: { id: true, programId: true, reportedById: true, status: true, storageKey: true, originalName: true },
  });
  const uploads = keys.map((key) => {
    const matches = drafts.filter((draft) => draft.storageKey === key && draft.programId === programId &&
      draft.reportedById === userId && draft.status === "DRAFT");
    if (matches.length !== 1 || !matches[0].originalName) {
      throw new ApiError("INVALID_PROGRESS_UPLOAD", "Setiap foto harus berasal dari upload terverifikasi milik Anda pada kegiatan ini.", 400);
    }
    return { ...matches[0], storageKey: key, originalName: matches[0].originalName };
  });
  const storage = getStorage();
  if (!storage.head) {
    throw new ApiError("STORAGE_HEAD_UNAVAILABLE", "Storage provider tidak mendukung verifikasi foto.", 503);
  }
  for (const upload of uploads) {
    let metadata;
    try {
      metadata = await storage.head(upload.storageKey);
    } catch {
      throw new ApiError("INVALID_PROGRESS_UPLOAD", "Foto progres belum ditemukan di object storage.", 400);
    }
    // MIME tidak disimpan pada ProgramProgress; gunakan metadata objek sebenarnya,
    // bukan nama file atau MIME yang diklaim client.
    if (!metadata.contentType || !ALLOWED_IMAGE_TYPES.includes(metadata.contentType)) {
      throw new ApiError("INVALID_PROGRESS_UPLOAD", "Tipe file upload progres harus berupa gambar yang diizinkan.", 400);
    }
  }
  return uploads;
}
