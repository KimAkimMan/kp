"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { surveyApi } from "@/lib/api";
import type { SurveyReview } from "@/lib/api/types";

const labels: Record<SurveyReview["decision"], string> = {
  PERLU_REVISI: "Perlu Revisi",
  DITOLAK: "Ditolak",
  DISETUJUI: "Disetujui",
};

/** Mounted with the survey id as key so another survey never sees stale notes. */
export function SurveyReviewNotes({ surveyId }: { surveyId: string }) {
  const [latestReview, setLatestReview] = useState<SurveyReview | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const requestId = useRef(0);

  const loadLatestReview = useCallback(async () => {
    const currentRequestId = ++requestId.current;
    try {
      const response = await surveyApi.reviews(surveyId);
      const latest = [...response.data.reviews].sort(
        (a, b) => Date.parse(b.reviewedAt) - Date.parse(a.reviewedAt),
      )[0] ?? null;
      if (requestId.current === currentRequestId) {
        setLatestReview(latest);
        setError("");
      }
    } catch (cause: unknown) {
      if (requestId.current === currentRequestId) {
        setError(cause instanceof Error ? cause.message : "Catatan review gagal dimuat.");
      }
    } finally {
      if (requestId.current === currentRequestId) setLoading(false);
    }
  }, [surveyId]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      await Promise.resolve();
      if (cancelled) return;
      await loadLatestReview();
    })();
    return () => {
      cancelled = true;
      requestId.current += 1;
    };
  }, [loadLatestReview]);

  return (
    <section className="rounded-xl border border-[#FCE6BD] bg-[#FEF7E9] p-4 text-xs text-[#35536F] space-y-3" aria-label="Catatan review Admin">
      <div className="flex items-center justify-between gap-3">
        <h4 className="font-bold text-[#143965]">Catatan Review Terbaru</h4>
        <button
          type="button"
          onClick={() => {
            setLoading(true);
            setError("");
            void loadLatestReview();
          }}
          disabled={loading}
          className="font-semibold text-[#1E4E8C] underline disabled:cursor-wait disabled:opacity-60"
        >
          {loading ? "Memuat..." : "Muat ulang"}
        </button>
      </div>
      {loading && <p role="status">Memuat catatan review...</p>}
      {error && <p role="alert">Catatan review gagal dimuat: {error}</p>}
      {!loading && !error && !latestReview && <p>Belum ada catatan review.</p>}
      {!loading && !error && latestReview && (
        <div key={latestReview.id} className="space-y-1">
          <p className="font-semibold">
            {labels[latestReview.decision]} · {latestReview.reviewer?.nama ?? "Admin"} ·{" "}
            {new Date(latestReview.reviewedAt).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })}
          </p>
          <p className="whitespace-pre-wrap">{latestReview.notes || "Tanpa catatan tambahan."}</p>
        </div>
      )}
    </section>
  );
}
