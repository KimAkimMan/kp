"use client";

import {
  Search,
  ClipboardCheck,
  Eye,
  RotateCcw,
} from "lucide-react";
import { FieldSurvey } from "../../../types";
import { currency } from "../../../utils/helpers";
import { defaultKecamatanList, standardCategories } from "../../../data/initialData";
import { Select, Input } from "@/app/components/ui/Input";
import { SurveyStatusBadge } from "../survey/SurveyStatusBadge";
import type { UseAdminSurveyFormReturn } from "./useAdminSurveyForm";
import { useMemo } from "react";

interface AdminSurveyListSectionProps {
  surveys: FieldSurvey[];
  form: UseAdminSurveyFormReturn;
}

const badgeKondisi = (kondisi: string) =>
  kondisi === "Baik"
    ? "bg-[#E7F6ED] text-[#258050] border-[#C8E8D5]"
    : kondisi === "Rusak Ringan"
    ? "bg-[#FEF7E9] text-[#B07300] border-[#FCE6BD]"
    : kondisi === "Rusak Sedang"
    ? "bg-[#FFF3E8] text-[#BD6C1E] border-[#FCDDC0]"
    : "bg-[#FDEEED] text-[#BD493B] border-[#F8C8C4]";

export function AdminSurveyListSection({ surveys, form }: AdminSurveyListSectionProps) {
  const {
    searchTerm, setSearchTerm, filterKategori, setFilterKategori,
    filterStatusKonversi, setFilterStatusKonversi, filterUrgensi, setFilterUrgensi,
    filterKecamatan, setFilterKecamatan, filteredSurveys, resetFilters, setSelectedSurveyId,
    totalSurveys, reviewableCount, unconvertedCount, convertedCount,
  } = form;
  const filters = [
    { key: "all", label: "Semua", count: totalSurveys },
    { key: "review", label: "Menunggu Verifikasi", count: reviewableCount },
    { key: "unconverted", label: "Belum Jadi Kegiatan", count: unconvertedCount },
    { key: "converted", label: "Sudah Jadi Kegiatan", count: convertedCount },
  ] as const;

  // Dynamic filter options based on actual survey data
  const kategoriOptions = useMemo(() => {
    const fromSurveys = Array.from(new Set(surveys.map((s) => s.kategori).filter(Boolean)));
    const all = [...new Set([...standardCategories, ...fromSurveys])];
    return all.sort();
  }, [surveys]);

  const urgensiOptions = useMemo(() => {
    const fromSurveys = Array.from(new Set(surveys.map((s) => s.tingkatUrgensi).filter(Boolean)));
    const standard = ["Tinggi / Mendesak", "Sedang", "Rendah"];
    const all = [...new Set([...standard, ...fromSurveys])];
    return all;
  }, [surveys]);

  const kecamatanOptions = useMemo(() => {
    const fromSurveys = Array.from(new Set(surveys.map((s) => s.kecamatan).filter(Boolean)));
    const all = [...new Set([...defaultKecamatanList, ...fromSurveys])];
    return all.sort();
  }, [surveys]);

  return (
    <section className="bg-white rounded-2xl border border-[#E1E9F0] shadow-xs overflow-hidden">
      <div className="p-5 border-b border-[#EAF0F4] space-y-3.5">
        <h3 className="text-base font-bold text-[#143965]">Daftar Hasil Survey Lapangan</h3>
        <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold" role="group" aria-label="Status survey">
          {filters.map(({ key, label, count }) => (
            <button
              type="button"
              key={key}
              aria-pressed={filterStatusKonversi === key}
              onClick={() => setFilterStatusKonversi(key)}
              className="px-3 py-2 rounded-lg bg-[#F4F7FA] text-[#35536F] hover:bg-[#E8F2F8] aria-pressed:bg-[#1E4E8C] aria-pressed:text-white"
            >
              {label} ({count})
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
          <div className="relative">
            <Search className="w-4 h-4 text-[#8AA2B5] absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              type="text"
              placeholder="Cari kegiatan, desa, surveyor, kode..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-[#1E4E8C]/20"
            />
          </div>

          <Select
            value={filterKategori}
            onChange={(e) => setFilterKategori(e.target.value)}
            className="w-full border border-[#CCD9E4] rounded-xl px-3 py-2 text-xs bg-white text-[#35536F] font-semibold"
          >
            <option value="">Semua Kategori Kegiatan</option>
            {kategoriOptions.map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </Select>

          <Select
            value={filterUrgensi}
            onChange={(e) => setFilterUrgensi(e.target.value)}
            className="w-full border border-[#CCD9E4] rounded-xl px-3 py-2 text-xs bg-white text-[#35536F]"
          >
            <option value="">Semua Tingkat Urgensi</option>
            {urgensiOptions.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </Select>

          <Select
            value={filterKecamatan}
            onChange={(e) => setFilterKecamatan(e.target.value)}
            className="w-full border border-[#CCD9E4] rounded-xl px-3 py-2 text-xs bg-white text-[#35536F]"
          >
            <option value="">Semua Kecamatan</option>
            {kecamatanOptions.map((k) => (
              <option key={k} value={k}>
                Kecamatan {k}
              </option>
            ))}
          </Select>
        </div>
        {(searchTerm || filterKategori || filterUrgensi || filterKecamatan || filterStatusKonversi !== "all") && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#35536F]">
            <span>Menampilkan {filteredSurveys.length} dari {totalSurveys} survey</span>
            <button type="button" onClick={resetFilters}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl font-bold bg-[#E8F2F8] text-[#1E4E8C] hover:bg-[#D5E6F3]">
              <RotateCcw className="w-3.5 h-3.5" /> Reset Semua Filter
            </button>
          </div>
        )}
      </div>

      <div className="p-5 sm:p-6 space-y-3.5 bg-[#FAFBFD]">
        {filteredSurveys.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] text-[#61738A] uppercase font-bold text-[11px] border-b border-[#EAF0F4]">
                <tr>
                  <th className="p-3.5">Kode & Tanggal</th>
                  <th className="p-3.5">Nama Kegiatan / Lokasi</th>
                  <th className="p-3.5">Kondisi</th>
                  <th className="p-3.5">Dimensi</th>
                  <th className="p-3.5">Estimasi Biaya</th>
                  <th className="p-3.5">Urgensi</th>
                  <th className="p-3.5">Status</th>
                  <th className="p-3.5 text-center">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAF0F4]">
                {filteredSurveys.map((srv) => {
                  return (
                    <tr key={srv.id} className="hover:bg-[#F9FBFC] transition">
                      <td className="p-3.5 whitespace-nowrap">
                        <span className="font-bold text-[#143965] block">
                          {srv.kodeSurvey}
                        </span>
                        <span className="text-[11px] text-[#65778B]">
                          {srv.tanggal}
                        </span>
                        <span className="block text-[10px] text-[#1E4E8C] font-semibold mt-0.5">
                          Oleh: {srv.surveyor}
                        </span>
                      </td>

                      <td className="p-3.5 min-w-[220px]">
                        <strong className="block text-[#143965] text-sm leading-snug">
                          {srv.namaKegiatan}
                        </strong>
                        <span className="text-[11px] text-[#65778B] block mt-0.5">
                          {srv.detailLokasi || `${srv.desaKelurahan}, Kec. ${srv.kecamatan}`}
                        </span>
                        <span className="inline-block mt-1 text-[10px] font-semibold px-2 py-0.5 rounded bg-[#EAF0F4] text-[#1E4E8C]">
                          {srv.kategori}
                        </span>
                      </td>

                      <td className="p-3.5 whitespace-nowrap">
                        <span className={`inline-block px-2.5 py-1 rounded-full text-[11px] font-bold border ${badgeKondisi(srv.kondisi)}`}>
                          {srv.kondisi}
                        </span>
                      </td>

                      <td className="p-3.5 whitespace-nowrap text-[#35536F]">
                        {srv.panjang ? (
                          <div>
                            <span>{srv.panjang} m</span>
                            {srv.lebar && <span className="text-[#8AA2B5]"> × {srv.lebar} m</span>}
                            {srv.luasVolume && (
                              <span className="block text-[11px] text-[#65778B]">({srv.luasVolume} {srv.satuan || "m²"})</span>
                            )}
                          </div>
                        ) : (
                          <span className="text-[#8AA2B5]">—</span>
                        )}
                      </td>

                      <td className="p-3.5 whitespace-nowrap font-bold text-[#148B87]">
                        {srv.estimasiBiaya ? currency(srv.estimasiBiaya) : "—"}
                      </td>

                      <td className="p-3.5 whitespace-nowrap">
                        <span className={`font-semibold text-[11px] ${srv.tingkatUrgensi === "Tinggi / Mendesak" ? "text-[#BD493B]" : srv.tingkatUrgensi === "Sedang" ? "text-[#BD6C1E]" : "text-[#258050]"}`}>
                          {srv.tingkatUrgensi}
                        </span>
                      </td>

                      <td className="p-3.5 whitespace-nowrap">
                        <SurveyStatusBadge survey={srv} />
                        {srv.submittedAt && (
                          <time dateTime={srv.submittedAt} className="block text-[11px] text-[#65778B] mt-1">
                            Terakhir diajukan {new Date(srv.submittedAt).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })}
                          </time>
                        )}
                      </td>

                      <td className="p-3.5 whitespace-nowrap text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            onClick={() => setSelectedSurveyId(srv.id)}
                            title="Lihat Detail Survey"
                            className="p-1.5 rounded-lg text-[#1E4E8C] hover:bg-[#E8F2F8] transition"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="text-center py-16 bg-white rounded-2xl border border-dashed border-[#CCD9E4] text-[#65778B] p-6">
            <ClipboardCheck className="w-12 h-12 mx-auto text-[#9BB1C2] mb-3" />
            <h4 className="font-bold text-base text-[#143965]">
              Tidak ada hasil survey yang sesuai filter
            </h4>
            <p className="text-xs text-[#65778B] mt-1 max-w-md mx-auto">
              Coba sesuaikan kata kunci pencarian, ubah filter kategori, atau reset
              filter status.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}

