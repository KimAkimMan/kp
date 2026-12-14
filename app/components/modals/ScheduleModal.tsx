"use client";

import { useDraft } from "@/app/components/ui/ConfirmationProvider";

import React, { useState } from "react";
import { AlertCircle } from "lucide-react";
import { FieldSurvey, Program } from "../../types";
import {
  currency,
  isRoadCategory,
  KONDISI_JALAN_OPTIONS,
} from "../../utils/helpers";
import { CurrencyInput } from "../ui/CurrencyInput";
import { ReadonlyValue, VolumeFields } from "../ui/VolumeFields";
import { parseRupiah, validateRupiah } from "../../utils/money";
import {
  VolumeFormState,
  getVolumeUnit,
  resolveVolumeState,
  volumeStateToDimensions,
} from "../../utils/volume";
import { ModalFrame } from "./ModalFrame";
import { Input } from "../ui/Input";

interface ScheduleModalProps {
  program: Program;
  /** Survei sumber kegiatan. Bila ada, satuan, dimensi, dan kondisi mengikuti survei (baca-saja). */
  sourceSurvey?: FieldSurvey | null;
  onClose: () => void;
  onSave: (data: Partial<Program>) => void;
}


const BULAN_PERIODE = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];

/** Contoh: 2027-01-01 s/d 2027-02-28 => "Januari–Februari 2027" (tahun mengikuti tanggal akhir). */
const buildPeriodeLabel = (mulai: string, selesai: string): string => {
  const [, mm] = mulai.split("-").map(Number);
  const [yy, sm] = selesai.split("-").map(Number);
  if (!mm || !sm || !yy) return "";
  const awal = BULAN_PERIODE[mm - 1];
  const akhir = BULAN_PERIODE[sm - 1];
  return `${awal === akhir ? awal : `${awal}–${akhir}`} ${yy}`;
};

export const ScheduleModal: React.FC<ScheduleModalProps> = ({
  program,
  sourceSurvey = null,
  onClose,
  onSave,
}) => {
  const isRoad = isRoadCategory(program.kategori);

  const formatForDateOnly = (dateStr?: string) => {
    if (!dateStr) return "";
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return "";
      const pad = (n: number) => String(n).padStart(2, "0");
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    } catch {
      return "";
    }
  };

  const fromSurvey = sourceSurvey != null;
  const numText = (n?: number | null) => (n != null ? String(n) : "");
  const [volume, setVolume] = useState<VolumeFormState>({
    satuan: (fromSurvey && sourceSurvey.satuan) || program.satuan || "Unit",
    panjang: numText(fromSurvey ? sourceSurvey.panjang : program.panjang),
    lebar: numText(fromSurvey ? sourceSurvey.lebar : program.lebarJalan),
    tinggi: numText(fromSurvey ? sourceSurvey.tinggi : program.tinggi),
    manual: program.targetAwal && program.targetAwal > 0 ? String(program.targetAwal) : "",
  });
  const satuan = volume.satuan;
  const hasBaseline = program.targetAwal > 0;
  const targetAwal = hasBaseline ? program.targetAwal : resolveVolumeState(volume);
  const [adjustTarget, setAdjustTarget] = useState(false);
  const [targetChangeReason, setTargetChangeReason] = useState("");
  const [targetVolume, setTargetVolume] = useState<string>(
    program.target && program.target > 0 ? String(program.target) : ""
  );
  const [penyedia, setPenyedia] = useState(program.penyedia || "");
  const [direktur, setDirektur] = useState(program.direktur || "");
  const [nilaiKontrak, setNilaiKontrak] = useState<string>(
    program.nilaiKontrak !== undefined && program.nilaiKontrak !== null
      ? String(program.nilaiKontrak)
      : ""
  );
  const [pagu, setPagu] = useState<string>(
    program.pagu !== undefined && program.pagu !== null
      ? String(program.pagu)
      : ""
  );
  const [noKontrak, setNoKontrak] = useState(program.noKontrak || "");
  const periodYear = program.periode?.match(/\b(?:19|20)\d{2}\b/)?.[0];

  const [tanggalMulai, setTanggalMulai] = useState(
    formatForDateOnly(program.tanggalMulai) || (periodYear ? `${periodYear}-01-01` : "")
  );
  const [tanggalSelesai, setTanggalSelesai] = useState(
    formatForDateOnly(program.tanggalSelesai) || (periodYear ? `${periodYear}-12-31` : "")
  );


  // Periode otomatis dari tanggal awal s/d akhir pelaksanaan.
  const periode = buildPeriodeLabel(tanggalMulai, tanggalSelesai);

  const [kondisiJalan, setKondisiJalan] = useState<string>(
    (fromSurvey && sourceSurvey.kondisi) || program.kondisiJalan || KONDISI_JALAN_OPTIONS[0]
  );
  const [error, setError] = useState("");

  const formatUnitLabel = (u: string) => {
    if (u === "m2") return "m² (meter persegi)";
    if (u === "m3") return "m³ (meter kubik)";
    if (u === "m'") return "m (meter)";
    if (u === "ha") return "ha (hektare)";
    if (u === "Unit") return "Unit";
    return u;
  };

  const close = useDraft([volume, adjustTarget, targetChangeReason, targetVolume, penyedia, direktur, nilaiKontrak, pagu, noKontrak, tanggalMulai, tanggalSelesai, kondisiJalan], onClose);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    const tAwal = targetAwal ?? 0;
    const tVol = adjustTarget ? Number(targetVolume) : (program.target > 0 ? program.target : tAwal);

    if (!Number.isFinite(tAwal) || tAwal <= 0) {
      setError("Target Awal wajib berupa angka lebih besar dari 0.");
      return;
    }
    if (!Number.isFinite(tVol) || tVol <= 0) {
      setError("Target Volume berjalan wajib berupa angka lebih besar dari 0.");
      return;
    }
    if (tVol < program.realisasi) {
      setError(
        "Target berjalan tidak boleh lebih kecil dari realisasi yang sudah tercatat."
      );
      return;
    }
    if (adjustTarget && tVol !== program.target && !targetChangeReason.trim()) {
      setError("Alasan penyesuaian target wajib diisi.");
      return;
    }
    if (!tanggalMulai) {
      setError("Tanggal awal pelaksanaan wajib diisi.");
      return;
    }
    if (!tanggalSelesai) {
      setError("Tanggal akhir pelaksanaan wajib diisi.");
      return;
    }
    if (!periode.trim()) {
      setError("Periode kegiatan wajib diisi.");
      return;
    }
    if (new Date(tanggalMulai) > new Date(tanggalSelesai)) {
      setError(
        "Tanggal awal pelaksanaan tidak boleh setelah tanggal akhir pelaksanaan."
      );
      return;
    }

    const paguError = validateRupiah(pagu, { required: true });
    if (paguError) {
      setError(`Pagu Anggaran: ${paguError}`);
      return;
    }
    const nilaiKontrakError = validateRupiah(nilaiKontrak, { max: parseRupiah(pagu), maxLabel: "pagu anggaran" });
    if (nilaiKontrakError) {
      setError(`Nilai Kontrak: ${nilaiKontrakError}`);
      return;
    }

    const formatIndoDate = (dateStr: string) => {
      try {
        const d = new Date(dateStr);
        return d.toLocaleDateString("id-ID", {
          day: "2-digit",
          month: "long",
          year: "numeric",
        });
      } catch {
        return dateStr;
      }
    };
    const jadwalLabel = `${formatIndoDate(tanggalMulai)} s/d ${formatIndoDate(tanggalSelesai)}`;

    const volumeDims = volumeStateToDimensions(volume);
    onSave({
      satuan,
      ...(!hasBaseline ? { targetAwal: tAwal } : {}),
      target: tVol,
      targetVolume: tVol,
      ...(adjustTarget && tVol !== program.target ? { targetChangeReason: targetChangeReason.trim() } : {}),
      penyedia: penyedia.trim(),
      direktur: direktur.trim(),
      nilaiKontrak: parseRupiah(nilaiKontrak),
      pagu: parseRupiah(pagu) ?? undefined,
      noKontrak: noKontrak.trim() || null,
      periode: periode.trim(),
      tanggalMulai,
      tanggalSelesai,
      jadwal: jadwalLabel,
      // Dimensi mengikuti satuan, bukan kategori kegiatan.
      ...(getVolumeUnit(satuan)?.dimensions.includes("panjang")
        ? { panjang: volumeDims.panjang ?? undefined } : {}),
      ...(getVolumeUnit(satuan)?.dimensions.includes("lebar")
        ? { lebarJalan: volumeDims.lebar ?? undefined } : {}),
      ...(getVolumeUnit(satuan)?.dimensions.includes("tinggi")
        ? { tinggi: volumeDims.tinggi ?? undefined } : {}),
      ...(isRoad ? { kondisiJalan } : {}),
    });
  };

  const formatIndoDateShort = (dateStr: string) => {
    try {
      const d = new Date(dateStr);
      return d.toLocaleDateString("id-ID", {
        day: "2-digit",
        month: "long",
        year: "numeric",
      });
    } catch {
      return dateStr;
    }
  };

  return (
    <ModalFrame title="Isi & Sesuaikan Data Kegiatan" onClose={close}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="bg-[#F6F9FB] border border-[#E0EBF2] p-4 rounded-xl text-xs space-y-1.5">
          <div>
            <strong className="text-[#143965]">Nama Kegiatan:</strong>{" "}
            {program.nama}
          </div>
          <div>
            <strong className="text-[#143965]">Kategori:</strong>{" "}
            {program.kategori}
          </div>
          <div>
            <strong className="text-[#143965]">Lokasi:</strong> {program.lokasi}
          </div>
          <div>
            <strong className="text-[#143965]">Pagu Anggaran:</strong>{" "}
            {currency(program.pagu)}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold text-[#35536F] uppercase tracking-wider mb-1">
              Penyedia CV / PT
            </label>
            <input
              type="text"
              value={penyedia}
              onChange={(e) => setPenyedia(e.target.value)}
              className="w-full border border-[#CCD9E4] rounded-xl px-3 py-2 text-sm bg-white"
              placeholder="Nama perusahaan pelaksana"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-[#35536F] uppercase tracking-wider mb-1">
              Direktur / Penanggung Jawab
            </label>
            <input
              type="text"
              value={direktur}
              onChange={(e) => setDirektur(e.target.value)}
              className="w-full border border-[#CCD9E4] rounded-xl px-3 py-2 text-sm bg-white"
              placeholder="Nama direktur"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <CurrencyInput
              label="Pagu Anggaran (Rp)"
              value={pagu}
              onChange={setPagu}
              required
              placeholder="Estimasi biaya kegiatan"
            />
          </div>
          <div>
            <CurrencyInput
              label="Nilai Kontrak Final (Rp)"
              value={nilaiKontrak}
              onChange={setNilaiKontrak}
              placeholder="Sesuai SPK"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold text-[#35536F] uppercase tracking-wider mb-1">
              Nomor Kontrak / SPK
            </label>
            <input
              type="text"
              value={noKontrak}
              onChange={(e) => setNoKontrak(e.target.value)}
              className="w-full border border-[#CCD9E4] rounded-xl px-3 py-2 text-sm bg-white"
              placeholder="602.1/.../SPK/..."
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#FBFDFE] p-3.5 rounded-xl border border-[#DFEAF0]">
          <div>
            <label className="block text-xs font-bold text-[#35536F] uppercase tracking-wider mb-1">
              Tanggal Awal Pelaksanaan *
            </label>
            <input
              type="date"
              value={tanggalMulai}
              onChange={(e) => setTanggalMulai(e.target.value)}
              className="w-full border border-[#CCD9E4] rounded-xl px-3 py-2 text-sm bg-white font-medium"
              required
            />
            <span className="text-[10px] text-[#65778B] mt-0.5 block">
              Pilih tanggal mulai pengerjaan
            </span>
          </div>
          <div>
            <label className="block text-xs font-bold text-[#35536F] uppercase tracking-wider mb-1">
              Tanggal Akhir Pelaksanaan *
            </label>
            <input
              type="date"
              value={tanggalSelesai}
              onChange={(e) => setTanggalSelesai(e.target.value)}
              className="w-full border border-[#CCD9E4] rounded-xl px-3 py-2 text-sm bg-white font-medium"
              required
            />
            <span className="text-[10px] text-[#65778B] mt-0.5 block">
              Pilih tanggal target selesai
            </span>
          </div>
        </div>

        <div className="space-y-3 bg-[#FBFDFE] p-3 rounded-xl border border-[#DFEAF0]">
          <VolumeFields
            value={volume}
            onChange={setVolume}
            targetLabel="Target Pekerjaan"
            readOnly={fromSurvey || hasBaseline}
          />
          {hasBaseline && (
            <p className="text-xs text-[#65778B]">Target awal {program.targetAwal} {formatUnitLabel(satuan)} disimpan sebagai riwayat dan tidak ditimpa saat menyimpan jadwal.</p>
          )}

          {isRoad &&
            (fromSurvey ? (
              <ReadonlyValue label="Kondisi Jalan" value={kondisiJalan} />
            ) : (
              <div>
                <label className="block text-xs font-bold text-[#35536F] uppercase tracking-wider mb-1">
                  Kondisi Jalan
                </label>
                <select
                  value={kondisiJalan}
                  onChange={(e) => setKondisiJalan(e.target.value)}
                  className="w-full border border-[#CCD9E4] rounded-xl px-3 py-2 text-sm bg-white"
                  required
                >
                  {KONDISI_JALAN_OPTIONS.map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </select>
              </div>
            ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold text-[#35536F] uppercase tracking-wider mb-1">
              Periode Kegiatan *
            </label>
            <input
              type="text"
              value={periode}
              readOnly
              className="w-full border border-[#CCD9E4] rounded-xl px-3 py-2 text-sm bg-[#F4F7FA] text-[#35536F] font-medium cursor-not-allowed"
              placeholder="Otomatis dari tanggal pelaksanaan"
              required
            />
            <span className="text-[10px] text-[#65778B] mt-0.5 block">
              Otomatis dari tanggal awal s/d akhir pelaksanaan.
            </span>
          </div>
          <div>
            <label className="block text-xs font-bold text-[#35536F] uppercase tracking-wider mb-1">
              Target Berjalan ({formatUnitLabel(satuan)})
            </label>
            <input
              type="number"
              step="any"
              min={program.realisasi}
              value={adjustTarget ? targetVolume : (program.target > 0 ? String(program.target) : String(targetAwal ?? ""))}
              onChange={(e) => setTargetVolume(e.target.value)}
              readOnly={!adjustTarget}
              className="w-full border border-[#CCD9E4] rounded-xl px-3 py-2 text-sm bg-white font-semibold text-[#148B87]"
              required={adjustTarget}
            />
            <span className="text-[10px] text-[#65778B] mt-0.5 block">
              Mengikuti target pekerjaan. Tidak boleh kurang dari realisasi ({program.realisasi}).
            </span>
            {program.target > 0 && (
              <label className="flex items-center gap-2 text-xs mt-2 text-[#35536F]">
                <input type="checkbox" checked={adjustTarget} onChange={(event) => setAdjustTarget(event.target.checked)} />
                Sesuaikan Target
              </label>
            )}
            {adjustTarget && (
              <Input
                aria-label="Alasan penyesuaian target"
                value={targetChangeReason}
                onChange={(event) => setTargetChangeReason(event.target.value)}
                placeholder="Alasan penyesuaian target (wajib)"
                required
                className="w-full border border-[#CCD9E4] rounded-xl px-3 py-2 mt-2 text-sm"
              />
            )}
          </div>
        </div>

        {error && (
          <div className="flex items-center gap-1.5 text-xs text-[#C44C3B] font-semibold">
            <AlertCircle className="w-4 h-4" /> {error}
          </div>
        )}

        <div className="flex justify-end gap-2.5 pt-4 border-t border-[#EAF0F4]">
          <button
            type="button"
            onClick={close}
            className="px-4 py-2.5 rounded-xl text-sm font-semibold bg-[#E8F2F8] text-[#1E4E8C] hover:bg-[#D8EAF5]"
          >
            Batal
          </button>
          <button
            type="submit"
            className="px-5 py-2.5 rounded-xl text-sm font-bold bg-[#1E4E8C] text-white hover:bg-[#143965]"
          >
            Simpan Pengaturan
          </button>
        </div>
      </form>
    </ModalFrame>
  );
};
