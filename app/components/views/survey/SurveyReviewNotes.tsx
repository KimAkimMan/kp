"use client";

import React, { useEffect, useState } from "react";
import { surveyApi } from "@/lib/api";
import type { SurveyReview } from "@/lib/api/types";

const labels: Record<SurveyReview["decision"], string> = {
  PERLU_REVISI: "Perlu Revisi",
  DITOLAK: "Ditolak",
  DISETUJUI: "Disetujui",
};

/** Mounted with the survey id as key so another survey never sees stale notes. */
export function SurveyReviewNotes({ surveyId }: { surveyId: string }) {
  const [reviews, setReviews] = useState<SurveyReview[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    void surveyApi.reviews(surveyId).then((response) => {
      if (!cancelled) setReviews(response.data.reviews);
    }).catch((cause: unknown) => {
      if (!cancelled) setError(cause instanceof Error ? cause.message : "Catatan review gagal dimuat.");
    }).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => { cancelled = true; };
  }, [surveyId]);

  return (
    <section className="rounded-xl border border-[#FCE6BD] bg-[#FEF7E9] p-4 text-xs text-[#35536F] space-y-3" aria-label="Catatan review Admin">
      <h4 className="font-bold text-[#143965]">Catatan Review Admin</h4>
      {loading && <p role="status">Memuat catatan review...</p>}
      {error && <p role="alert">Catatan review gagal dimuat: {error}</p>}
      {!loading && !error && reviews.length === 0 && <p>Belum ada catatan review.</p>}
      {reviews.map((review) => (
        <div key={review.id} className="space-y-1">
          <p className="font-semibold">{labels[review.decision]} · {review.reviewer?.nama ?? "Admin"} · {new Date(review.reviewedAt).toLocaleDateString("id-ID")}</p>
          <p className="whitespace-pre-wrap">{review.notes || "Tanpa catatan tambahan."}</p>
        </div>
      ))}
    </section>
  );
}
