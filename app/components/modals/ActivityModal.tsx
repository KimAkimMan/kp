"use client";

import { useDraft } from "@/app/components/ui/ConfirmationProvider";

import { isAvailableOperator } from "@/app/utils/helpers";
import React, { useState } from "react";
import { AlertCircle } from "lucide-react";
import { Program, User } from "../../types";
import { defaultKecamatanList, standardCategories } from "../../data/initialData";
import { CurrencyInput } from "../ui/CurrencyInput";
import { parseRupiah, validateRupiah } from "../../utils/money";
import { LAINNYA_UNIT, VOLUME_UNITS } from "../../utils/volume";
import { ModalFrame } from "./ModalFrame";
import { Input } from "../ui/Input";

interface ActivityModalProps {
  activity?: Program | null;
  operators?: User[];
  onClose: () => void;
  onSave: (data: Partial<Program>) => void | Promise<void>;
}

export const ActivityModal: React.FC<ActivityModalProps> = ({
  activity,
  operators = [],
  onClose,
  onSave,
}) => {
  const [kategori, setKategori] = useState(activity?.kategori || "");
  const [nama, setNama] = useState(activity?.nama || "");
  const [satuan, setSatuan] = useState(activity?.satuan || "");
  const [pagu, setPagu] = useState<string>(
    activity?.pagu !== undefined ? String(activity.pagu) : "0"
  );
  const [kecamatan, setKecamatan] = useState(activity?.kecamatan || "");
  const [desa, setDesa] = useState(activity?.desaKelurahan || "");
  const [detailLokasi, setDetailLokasi] = useState(
    activity?.detailLokasi || ""
  );
  const [operatorId, setOperatorId] = useState<string>(
    activity?.operatorPengelolaId !== undefined &&
      activity?.operatorPengelolaId !== null
      ? String(activity.operatorPengelolaId)
      : ""
  );
  const [assignmentReason, setAssignmentReason] = useState("");
  const hasOwner = activity?.operatorPengelolaId != null;
  const needsReason = hasOwner && operatorId !== String(activity.operatorPengelolaId);
  const units = VOLUME_UNITS.filter((u) => u.value !== LAINNYA_UNIT);
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const close = useDraft([kategori, nama, satuan, pagu, kecamatan, desa, detailLokasi, operatorId, assignmentReason], onClose);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (!kategori) {
      setError("Kategori kegiatan wajib dipilih.");
      return;
    }
    if (!nama.trim()) {
      setError("Nama kegiatan wajib diisi.");
      return;
    }
    if (!satuan.trim()) {
      setError("Satuan pengukuran wajib dipilih.");
      return;
    }
    if (needsReason && !assignmentReason.trim()) {
      setError("Alasan alih penugasan wajib diisi.");
      return;
    }
    const paguError = validateRupiah(pagu);
    if (paguError) {
      setError(`Nilai pagu anggaran: ${paguError}`);
      return;
    }
    const paguNum = parseRupiah(pagu);

    const fullLocation = [detailLokasi.trim(), desa.trim(), kecamatan.trim()]
      .filter(Boolean)
      .join(", ");

    const assignedOp = operators.find((u) => String(u.id) === operatorId);
    if (operatorId && (!assignedOp || !isAvailableOperator(assignedOp))) {
      setError("Operator yang dipilih tidak tersedia. Muat ulang daftar operator atau pilih belum ditugaskan.");
      return;
    }

    setIsSubmitting(true);
    try {
      await onSave({
        kategori,
        nama: nama.trim(),
        namaKegiatan: nama.trim(),
        satuan: satuan.trim() || "Unit",
        ...(paguNum !== null ? { pagu: paguNum } : {}),
        kecamatan: kecamatan.trim(),
        desaKelurahan: desa.trim(),
        detailLokasi: detailLokasi.trim(),
        lokasi: fullLocation || activity?.lokasi || "Kabupaten Kuningan",
        operatorPengelola: assignedOp ? assignedOp.nama : null,
        operatorPengelolaId: assignedOp ? assignedOp.id : null,
        ...(needsReason ? { assignmentNotes: assignmentReason.trim() } : {}),
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ModalFrame
      title={activity ? "Ubah Master Kegiatan" : "Tambah Master Kegiatan"}
      onClose={close}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-bold text-[#35536F] uppercase tracking-wider mb-1">
            Kategori / Jenis Kegiatan
          </label>
          <select
            value={kategori}
            onChange={(e) => setKategori(e.target.value)}
            className="w-full border border-[#CCD9E4] rounded-xl px-3 py-2 text-sm bg-white"
            required
          >
            <option value="">Pilih kategori...</option>
            {kategori && !standardCategories.includes(kategori) && (
              <option value={kategori}>{kategori}</option>
            )}
            {standardCategories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-bold text-[#35536F] uppercase tracking-wider mb-1">
            Nama Kegiatan
          </label>
          <input
            type="text"
            value={nama}
            onChange={(e) => setNama(e.target.value)}
            className="w-full border border-[#CCD9E4] rounded-xl px-3 py-2 text-sm bg-white"
            placeholder="Contoh: Pembangunan Jalan Usaha Tani"
            required
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-[#35536F] uppercase tracking-wider mb-1">
            Satuan Pengukuran
          </label>
          <select
            value={satuan}
            onChange={(e) => setSatuan(e.target.value)}
            className="w-full border border-[#CCD9E4] rounded-xl px-3 py-2 text-sm bg-white"
            required
          >
            <option value="">Pilih satuan...</option>
            {satuan && !units.some((u) => u.value === satuan) && (
              <option value={satuan}>{satuan}</option>
            )}
            {units.map((u) => (
              <option key={u.value} value={u.value}>
                {u.label}
              </option>
            ))}
          </select>
          <span className="text-[11px] text-[#65778B] block mt-1">
            Satuan yang digunakan untuk mengukur target dan realisasi kegiatan.
          </span>
        </div>

        <CurrencyInput
          label="Nilai Pagu Anggaran (Rp)"
          value={pagu}
          onChange={setPagu}
          placeholder="0"
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold text-[#35536F] uppercase tracking-wider mb-1">
              Kecamatan
            </label>
            <select
              value={kecamatan}
              onChange={(e) => setKecamatan(e.target.value)}
              className="w-full border border-[#CCD9E4] rounded-xl px-3 py-2 text-sm bg-white"
              required
            >
              <option value="">Pilih kecamatan...</option>
              {kecamatan && !defaultKecamatanList.includes(kecamatan) && (
                <option value={kecamatan}>{kecamatan}</option>
              )}
              {defaultKecamatanList.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-[#35536F] uppercase tracking-wider mb-1">
              Desa / Kelurahan
            </label>
            <input
              type="text"
              value={desa}
              onChange={(e) => setDesa(e.target.value)}
              className="w-full border border-[#CCD9E4] rounded-xl px-3 py-2 text-sm bg-white"
              placeholder="Nama desa atau kelurahan"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold text-[#35536F] uppercase tracking-wider mb-1">
            Detail Lokasi / Ruas Jalan
          </label>
          <input
            type="text"
            value={detailLokasi}
            onChange={(e) => setDetailLokasi(e.target.value)}
            className="w-full border border-[#CCD9E4] rounded-xl px-3 py-2 text-sm bg-white"
            placeholder="Contoh: Ruas Jalan Blok Wage RT 02/01"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-[#35536F] uppercase tracking-wider mb-1">
            {hasOwner ? "Alihkan Penugasan Operator" : "Tugaskan Operator Pelaksana (Opsional)"}
          </label>
          <select
            value={operatorId}
            onChange={(e) => setOperatorId(e.target.value)}
            className="w-full border border-[#CCD9E4] rounded-xl px-3 py-2 text-sm bg-white font-medium text-[#143965]"
          >
            <option value="">
              -- Belum Ditugaskan (Operator harus mengambil kegiatan terlebih dahulu) --
            </option>
            {operators
              .filter(isAvailableOperator)
              .map((u) => (
                <option key={u.id} value={u.id}>
                  {u.nama} ({u.email})
                </option>
              ))}
          </select>
          <span className="text-[11px] text-[#65778B] block mt-1">
            Kegiatan yang belum ditugaskan akan langsung muncul di akun Operator untuk diambil dan dilengkapi.
          </span>
        </div>

        {needsReason && (
          <div>
            <label className="block text-xs font-bold text-[#35536F] mb-1" htmlFor="assignment-reason">Alasan alih penugasan *</label>
            <Input id="assignment-reason" value={assignmentReason} onChange={(event) => setAssignmentReason(event.target.value)} required />
          </div>
        )}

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
            disabled={isSubmitting}
            className="px-5 py-2.5 rounded-xl text-sm font-bold bg-[#1E4E8C] text-white hover:bg-[#143965] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSubmitting ? "Menyimpan..." : "Simpan Master Kegiatan"}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
};
