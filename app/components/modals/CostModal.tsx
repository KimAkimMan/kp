"use client";

import { createOperationId } from "@/lib/api/operation-id";
import { useDraft } from "@/app/components/ui/ConfirmationProvider";

import React, { useState } from "react";
import { AlertCircle } from "lucide-react";
import { Program } from "../../types";
import { currency, remBudget } from "../../utils/helpers";
import { parseRupiah, validateRupiah } from "../../utils/money";
import { CurrencyInput } from "../ui/CurrencyInput";
import { ModalFrame } from "./ModalFrame";

export interface CostSubmission {
  tanggal: string;
  tahap: string;
  uraian: string;
  nominal: number;
  proof?: File;
  idempotencyKey: string;
}

interface CostModalProps {
  program: Program;
  onClose: () => void;
  onSave: (cost: CostSubmission) => void;
}

export const CostModal: React.FC<CostModalProps> = ({
  program,
  onClose,
  onSave,
}) => {
  const [tanggal, setTanggal] = useState("");
  const [tahap, setTahap] = useState("");
  const [uraian, setUraian] = useState("");
  const [nominal, setNominal] = useState("");
  const [proof, setProof] = useState<File>();
  const pending = React.useRef<{ payload: string; proof?: File; key: string } | null>(null);
  const [error, setError] = useState("");

  const sisa = remBudget(program);

  const close = useDraft([tanggal, tahap, uraian, nominal, proof?.name], onClose);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!tanggal || !tahap.trim() || !uraian.trim()) {
      setError("Semua field tanggal, tahap, dan uraian wajib diisi.");
      return;
    }
    const nominalError = validateRupiah(nominal, { required: true, max: sisa, maxLabel: `sisa pagu (${currency(sisa)})` });
    if (nominalError) {
      setError(`Nominal biaya: ${nominalError}`);
      return;
    }
    const amount = parseRupiah(nominal) ?? 0;

    if (amount <= 0) {
      setError("Nominal biaya harus lebih dari nol.");
      return;
    }
    const payload = JSON.stringify([tanggal, tahap.trim(), uraian.trim(), amount]);
    if (pending.current?.payload !== payload || pending.current.proof !== proof) {
      pending.current = { payload, proof, key: createOperationId() };
    }
    onSave({
      tanggal,
      tahap: tahap.trim(),
      uraian: uraian.trim(),
      nominal: amount,
      proof,
      idempotencyKey: pending.current.key,
    });
  };

  return (
    <ModalFrame title="Ajukan Biaya Kegiatan" onClose={close}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="bg-[#F6FBFD] p-3.5 rounded-xl border border-[#D6E5EC] text-xs">
          <p className="text-[#65778B] m-0">Sisa pagu anggaran kegiatan ini:</p>
          <strong className="block text-base text-[#143965] font-bold mt-0.5">
            {currency(sisa)}
          </strong>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold text-[#35536F] uppercase tracking-wider mb-1">
              Tanggal Penggunaan
            </label>
            <input
              type="date"
              value={tanggal}
              onChange={(e) => setTanggal(e.target.value)}
              className="w-full border border-[#CCD9E4] rounded-xl px-3 py-2 text-sm bg-white"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-[#35536F] uppercase tracking-wider mb-1">
              Tahap / Jenis Pekerjaan
            </label>
            <input
              type="text"
              value={tahap}
              onChange={(e) => setTahap(e.target.value)}
              className="w-full border border-[#CCD9E4] rounded-xl px-3 py-2 text-sm bg-white"
              placeholder="Contoh: Pembelian material U-ditch"
              required
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold text-[#35536F] uppercase tracking-wider mb-1">
            Uraian Rinci Pengeluaran
          </label>
          <input
            type="text"
            value={uraian}
            onChange={(e) => setUraian(e.target.value)}
            className="w-full border border-[#CCD9E4] rounded-xl px-3 py-2 text-sm bg-white"
            placeholder="Keterangan transaksi"
            required
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <CurrencyInput
            label="Nominal Pengeluaran (Rp)"
            value={nominal}
            onChange={setNominal}
            required
            placeholder="0"
          />
          <div>
            <label className="block text-xs font-bold text-[#35536F] uppercase tracking-wider mb-1">
              Bukti Kuitansi / Nota
            </label>
            <input
              type="file"
              accept="image/jpeg,image/png,application/pdf"
              onChange={(e) => setProof(e.target.files?.[0])}
              className="w-full border border-[#CCD9E4] rounded-xl px-3 py-1.5 text-xs bg-white file:mr-2 file:py-1 file:px-2.5 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-[#EDF4F8] file:text-[#1E4E8C]"
            />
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
            Ajukan Biaya
          </button>
        </div>
      </form>
    </ModalFrame>
  );
};
