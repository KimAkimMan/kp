"use client";

import React from "react";
import { Program, AdviceRecord } from "../../../types";
import { DeleteAdviceButton } from "../../DeleteAdviceButton";
import { PimpinanAchievementSection } from "../../PimpinanAchievementSection";

interface DashboardPimpinanSectionProps {
  programs: Program[];
  adviceRecords: AdviceRecord[];
  selectedProgramId: number | "";
  onSelectProgramId: (id: number | "") => void;
  recipientOperator: string;
  adviceText: string;
  onAdviceTextChange: (text: string) => void;
  adviceError: string;
  isSubmitting: boolean;
  onSubmit: (e: React.FormEvent) => void | Promise<void>;
  onDeleteAdvice: (id: string) => Promise<void>;
}

export function DashboardPimpinanSection({
  programs,
  adviceRecords,
  selectedProgramId,
  onSelectProgramId,
  recipientOperator,
  adviceText,
  onAdviceTextChange,
  adviceError,
  isSubmitting,
  onSubmit,
  onDeleteAdvice,
}: DashboardPimpinanSectionProps) {
  return (
    <>
      {programs.length > 0 && <PimpinanAchievementSection programs={programs} />}

      <section
        id="kotak-saran"
        className="bg-white rounded-2xl p-6 border border-[#E1E9F0] shadow-xs scroll-mt-6"
      >
        <h3 className="text-base font-bold text-[#143965] mb-1">
          Saran dan Arahan Pimpinan
        </h3>
        <p className="text-xs text-[#65778B] mb-4">
          Sampaikan arahan kepada Operator berdasarkan kegiatan yang tersedia
          untuk ditindaklanjuti di lapangan.
        </p>

        <form className="space-y-4" onSubmit={onSubmit}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <select
              value={selectedProgramId}
              onChange={(e) => onSelectProgramId(e.target.value ? Number(e.target.value) : "")}
              className="w-full border border-[#CCD9E4] rounded-xl px-3 py-2 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-[#1E4E8C]/20"
            >
              <option value="">-- Pilih kegiatan --</option>
              {programs.map((p) => (
                <option key={p.id} value={p.id} disabled={!p.operatorPengelolaId}>
                  {p.nama}{!p.operatorPengelolaId && " (belum ditugaskan)"}
                </option>
              ))}
            </select>

            <input
              type="text"
              value={recipientOperator}
              readOnly
              placeholder="Pilih kegiatan terlebih dahulu"
              className="w-full border border-[#CCD9E4] rounded-xl px-3 py-2 text-xs bg-[#F6F9FB] text-[#65778B]"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[#35536F] uppercase tracking-wider mb-1">
              Isi Saran / Arahan
            </label>
            <textarea
              value={adviceText}
              onChange={(e) => onAdviceTextChange(e.target.value)}
              rows={3}
              placeholder="Tuliskan saran perbaikan, arahan percepatan, atau evaluasi..."
              className="w-full border border-[#CCD9E4] rounded-xl px-3 py-2 text-sm bg-white"
              required
            ></textarea>
          </div>

          {adviceError && (
            <p className="text-xs font-semibold text-[#BD493B]">{adviceError}</p>
          )}

          <button
            type="submit"
            disabled={isSubmitting || !programs.some(p => p.id === selectedProgramId && p.operatorPengelolaId)}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold bg-[#1E4E8C] text-white hover:bg-[#143965] transition shadow-xs disabled:opacity-60"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3m2 10H5a2 2 0 01-2-2V6a2 2 0 012-2h10a2 2 0 012 2v16l-7-3z"
              />
            </svg>
            {isSubmitting ? "Menyimpan..." : "Simpan Saran"}
          </button>
        </form>

        <div className="mt-6 pt-6 border-t border-[#EAF0F4]">
          <h4 className="text-sm font-bold text-[#143965] mb-3">
            Riwayat Arahan Tersimpan ({adviceRecords.length})
          </h4>
          {adviceRecords.length > 0 ? (
            <div className="overflow-x-auto border border-[#E3EBF0] rounded-xl">
              <table className="w-full text-xs text-left max-md:block">
                <thead className="bg-[#F6F9FB] text-[#61738A] uppercase font-bold text-[11px] max-md:sr-only">
                  <tr>
                    <th className="p-3">Kegiatan</th>
                    <th className="p-3">Operator</th>
                    <th className="p-3">Saran / Arahan</th>
                    <th className="p-3">Tanggal</th>
                    <th className="p-3">Status</th>
                    <th className="p-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAF0F4] max-md:block">
                  {[...adviceRecords]
                    .reverse()
                    .map((r) => (
                      <tr key={r.id} className="hover:bg-[#FBFDFE] max-md:flex max-md:flex-col max-md:items-start max-md:gap-2 max-md:p-3">
                        <td className="md:p-3 font-semibold text-[#143965] wrap-anywhere">
                          {r.namaKegiatan}
                        </td>
                        <td className="md:p-3 text-[#65778B] wrap-anywhere">
                          <span className="md:hidden">Operator: </span>
                          {r.operatorPenerima}
                        </td>
                        <td className="md:p-3 text-[#18304B] wrap-anywhere">{r.isi}</td>
                        <td className="md:p-3 text-[#65778B] whitespace-nowrap">
                          {r.tanggal}
                        </td>
                        <td className="md:p-3">
                          <span className={`badge ${r.status === "Sudah ditindaklanjuti" ? "selesai" : "belum"}`}>
                            {r.status}
                          </span>
                        </td>
                        <td className="md:p-3 text-right max-md:self-end">
                          <DeleteAdviceButton advice={r} onDelete={onDeleteAdvice} />
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="text-center py-8 text-[#65778B] border border-dashed border-[#CCD9E4] rounded-xl text-xs">
              Belum ada saran dan arahan tersimpan.
            </div>
          )}
        </div>
      </section>
    </>
  );
}
