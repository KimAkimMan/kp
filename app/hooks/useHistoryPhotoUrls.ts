"use client";

import { useEffect, useState } from "react";
import { programApi } from "@/lib/api";
import type { HistoryItem } from "../types";

export interface HistoryPhotoLink {
  previewUrl: string;
  downloadUrl: string;
  originalName: string;
}

/**
 * Mengambil presigned URL object storage untuk foto dokumentasi pada riwayat progres.
 * Foto bersifat private, jadi URL harus dibuat oleh handler server (bukan URL publik bucket).
 */
export function useHistoryPhotoUrls(histories: HistoryItem[] | undefined) {
  const targetKey = (histories ?? [])
    .filter((history) => history.id !== undefined && Boolean(history.storageKey))
    .map((history) => `${history.id}:${history.storageKey}`)
    .join("|");
  const [result, setResult] = useState<{
    key: string;
    links: Record<number, HistoryPhotoLink[]>;
  }>({ key: "", links: {} });

  useEffect(() => {
    const targets = (histories ?? []).filter(
      (history) => history.id !== undefined && Boolean(history.storageKey),
    );
    if (targets.length === 0) return;

    let cancelled = false;
    void (async () => {
      const next: Record<number, HistoryPhotoLink[]> = {};
      await Promise.all(
        targets.map(async (history) => {
          try {
            const response = await programApi.historyPhoto(history.id as number);
            next[history.id as number] = response.data.downloads.map((download) => ({
              previewUrl: download.downloadUrl,
              downloadUrl: download.attachmentUrl || download.downloadUrl,
              originalName: download.originalName,
            }));
          } catch {
            // Biarkan kosong; UI menampilkan status foto tidak tersedia.
          }
        }),
      );
      if (!cancelled) {
        setResult({ key: targetKey, links: next });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [histories, targetKey]);

  return {
    linksByHistoryId: result.key === targetKey ? result.links : {},
    loading: targetKey.length > 0 && result.key !== targetKey,
  };
}
