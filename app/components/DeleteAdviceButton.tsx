"use client";

import { Trash2 } from "lucide-react";
import type { AdviceRecord } from "../types";
import { useConfirmation } from "./ui/ConfirmationProvider";

interface DeleteAdviceButtonProps {
  advice: AdviceRecord;
  onDelete: (id: string) => Promise<void>;
}

export function DeleteAdviceButton({ advice, onDelete }: DeleteAdviceButtonProps) {
  const { ask } = useConfirmation();
  const confirmDelete = () => {
    const preview = advice.isi.length > 100 ? advice.isi.slice(0, 100).trimEnd() + "…" : advice.isi;
    ask({
      title: "Hapus saran atau arahan?",
      message: `Hapus pesan “${preview}” dari ${advice.identitasPimpinan} untuk kegiatan “${advice.namaKegiatan}”? Pesan dan semua balasannya akan dihapus permanen.`,
      confirmLabel: "Ya, Hapus",
      danger: true,
      onConfirm: () => onDelete(advice.id),
    });
  };

  return (
    <button
      type="button"
      onClick={confirmDelete}
      aria-label={`Hapus arahan untuk ${advice.namaKegiatan}`}
      className="inline-flex items-center gap-1.5 rounded-lg border border-[#F6D1CE] bg-white px-3 py-2 text-xs font-semibold text-[#A6382E] transition hover:bg-[#FDEEED] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#BD493B]"
    >
      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Hapus
    </button>
  );
}
