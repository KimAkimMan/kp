import { programHistoryRepository } from "./program-history.repository";
import { ApiError } from "@/lib/http/api-error";
import type { AuthenticatedUser } from "@/modules/auth/auth.types";
import { presignDownload } from "@/modules/storage/direct-upload.service";

function mimeTypeFromFilename(name: string): string {
  const ext = name.split(".").pop()?.toLowerCase();
  switch (ext) {
    case "png":
      return "image/png";
    case "webp":
      return "image/webp";
    case "gif":
      return "image/gif";
    default:
      return "image/jpeg";
  }
}

export const programHistoryService = {
  async list(programId: number, user?: { role: string; id: number }) {
    return programHistoryRepository.list(programId, user);
  },

  /**
   * Buat presigned URL untuk foto dokumentasi pada satu baris riwayat progres.
   * Foto disimpan sebagai private object di object storage (R2), sehingga harus
   * diambil melalui handler server dengan aturan akses yang sama seperti riwayat.
   */
  async downloadPhoto(historyId: number, user: AuthenticatedUser) {
    if (user.role !== "ADMIN" && user.role !== "OPERATOR" && user.role !== "PIMPINAN") {
      throw new ApiError("FORBIDDEN", "Hanya Admin, Operator, dan Pimpinan yang dapat melihat foto riwayat.", 403);
    }
    const history = await programHistoryRepository.findPhotoById(historyId);
    if (!history) {
      throw new ApiError("HISTORY_NOT_FOUND", "Riwayat progres tidak ditemukan.", 404);
    }
    // Operator hanya boleh mengakses foto program yang dia kelola.
    if (user.role === "OPERATOR" && history.program.operatorPengelolaId !== user.id) {
      throw new ApiError("FORBIDDEN", "Anda tidak dapat mengakses foto riwayat program ini.", 403);
    }

    const keys = (history.storageKey ?? "")
      .split(",")
      .map((key) => key.trim())
      .filter(Boolean);
    const names = (history.originalName ?? "").split(",").map((name) => name.trim());
    if (keys.length === 0) {
      throw new ApiError("HISTORY_PHOTO_NOT_FOUND", "Foto riwayat tidak ditemukan.", 404);
    }

    const downloads = await Promise.all(
      keys.map(async (key, index) => {
        const originalName = names[index] || `foto-riwayat-${index + 1}.jpg`;
        const mimeType = mimeTypeFromFilename(originalName);
        const [inline, attachment] = await Promise.all([
          presignDownload(key, originalName, mimeType, "inline"),
          presignDownload(key, originalName, mimeType, "attachment"),
        ]);
        return {
          storageKey: key,
          originalName,
          mimeType,
          downloadUrl: inline.downloadUrl,
          attachmentUrl: attachment.downloadUrl,
          expiresAt: inline.expiresAt,
          expiresInSeconds: inline.expiresInSeconds,
        };
      }),
    );

    return {
      history: {
        id: history.id,
        programId: history.programId,
        storageKey: history.storageKey,
        originalName: history.originalName,
      },
      downloads,
    };
  },
};
