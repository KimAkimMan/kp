"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { AlertTriangle, HelpCircle } from "lucide-react";

export interface Confirmation {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
  showReasonInput?: boolean;
  reasonPlaceholder?: string;
  onConfirm: (reason?: string) => unknown;
}

type Props = Confirmation & { open: boolean; onCancel: () => void };

export function ConfirmDialog({ open, ...props }: Props) {
  return open ? <DialogContent {...props} /> : null;
}

function DialogContent({ title, message, confirmLabel, cancelLabel = "Batal", danger,
  showReasonInput, reasonPlaceholder, onConfirm, onCancel }: Omit<Props, "open">) {
  const dialog = useRef<HTMLDialogElement>(null);
  const locked = useRef(false);
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const id = useId();
  const Icon = danger ? AlertTriangle : HelpCircle;

  useEffect(() => {
    const modal = dialog.current!;
    modal.showModal();
    return () => modal.close();
  }, []);

  const cancel = () => { if (!locked.current) onCancel(); };
  const submit = async () => {
    if (locked.current || (showReasonInput && !reason.trim())) return;
    locked.current = true;
    setBusy(true);
    setError("");
    try {
      await onConfirm(showReasonInput ? reason.trim() : undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Tindakan gagal. Silakan coba lagi.");
    } finally {
      locked.current = false;
      setBusy(false);
    }
  };

  return (
    <dialog ref={dialog} aria-labelledby={id} aria-describedby={id + "-message"} aria-busy={busy}
      onCancel={(event) => { event.preventDefault(); cancel(); }}
      onKeyDown={(event) => { if (event.key === "Escape") event.stopPropagation(); }}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-[#DCE5ED] backdrop:bg-[#0B2540]/60 backdrop:backdrop-blur-sm">
      <div className="flex items-start gap-3">
        <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${danger ? "bg-[#FDEEED] text-[#BD493B]" : "bg-[#E8F2F8] text-[#143965]"}`}>
          <Icon className="w-5 h-5" />
        </div>
        <div className="min-w-0 break-words">
          <h3 id={id} className="text-base font-bold text-[#143965]">{title}</h3>
          <p id={id + "-message"} className="text-sm text-[#65778B] mt-1">{message}</p>
        </div>
      </div>
      {showReasonInput && (
        <label className="block mt-4 text-xs text-[#65778B]">Alasan wajib diisi
          <textarea value={reason} disabled={busy} required onChange={(e) => setReason(e.target.value)}
            placeholder={reasonPlaceholder ?? "Masukkan alasan..."} rows={3}
            className="mt-1 w-full px-3 py-2 border border-[#CCD9E4] rounded-xl text-sm bg-white focus:ring-2 focus:ring-[#143965]/20 resize-none" />
        </label>
      )}
      {error && <p role="alert" className="mt-3 text-sm text-[#BD493B]">{error}</p>}
      <div className="mt-6 flex flex-wrap justify-end gap-3">
        <button type="button" disabled={busy} onClick={cancel} className="px-4 py-2 rounded-lg text-xs font-bold text-[#65778B] hover:bg-[#F4F7FA] disabled:opacity-50">{cancelLabel}</button>
        <button type="button" onClick={submit} disabled={busy || (showReasonInput && !reason.trim())}
          className={`px-5 py-2 rounded-lg text-xs font-bold text-white transition disabled:opacity-50 ${danger ? "bg-[#BD493B] hover:bg-[#9E3B2F]" : "bg-[#143965] hover:bg-[#0E2849]"}`}>
          {busy ? "Memproses..." : confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
