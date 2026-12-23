"use client";

import { useConfirmation, useDirtyForm } from "@/app/components/ui/ConfirmationProvider";

import React, { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Calendar,
  FileDown,
  Lock,
} from "lucide-react";
import { Program, User } from "../../types";
import { canEditProgram, operatorAssignment } from "../../utils/helpers";
import { programApi } from "@/modules/programs/program.client";
import { cumulativeVolume, roundVolume } from "@/modules/programs/program-volume";
import { Select } from "@/app/components/ui/Input";
import { ConfirmDialog } from "@/app/components/ui/ConfirmDialog";
import { ScheduleMetricsGrid } from "./schedule/ScheduleMetricsGrid";
import { ScheduleProgramDetails } from "./schedule/ScheduleProgramDetails";
import { ScheduleProgressForm } from "./schedule/ScheduleProgressForm";
import { ScheduleVerifySections } from "./schedule/ScheduleVerifySections";

interface CostItem {
  id: number;
  programId: number;
  tanggal: string;
  uraian: string;
  nominal: number;
  status: "DIAJUKAN" | "DIVERIFIKASI" | "DITOLAK";
  rejectionReason: string | null;
  keterangan: string | null;
  inputBy?: { id: number; nama: string } | null;
  verifiedBy?: { id: number; nama: string } | null;
  verifiedAt?: string | null;
}

interface ScheduleViewProps {
  currentUser: User;
  programs: Program[];
  selectedProgramId: number;
  onSelectProgramId: (id: number) => void;
  onBack: () => void;
  onOpenScheduleModal: (p: Program) => void;
  onOpenCostModal: (p: Program) => void;
  onSaveProgress: (data: {
    tanggal: string;
    status: "Belum Dikerjakan" | "Sedang Dikerjakan";
    tahap: string;
    realisasi: number;
    catatan: string;
    photoFiles: File[];
  }) => Promise<boolean>;
  onMarkComplete: (program: Program, photos: File[]) => Promise<void>;
  onNotify: (message: string, type?: "success" | "error") => void;
  onVerifyCost?: (
    costId: number,
    decision: "APPROVED" | "REJECTED",
    rejectionReason?: string
  ) => Promise<void>;
}

export const ScheduleView: React.FC<ScheduleViewProps> = ({
  currentUser,
  programs,
  selectedProgramId,
  onSelectProgramId,
  onBack,
  onOpenScheduleModal,
  onOpenCostModal,
  onSaveProgress: onSaveProgressProp,
  onMarkComplete: onMarkCompleteProp,
  onNotify,
  onVerifyCost,
}) => {
  const accessiblePrograms = currentUser.role !== "Operator" ? programs : programs.filter((p) => {
    const owner = operatorAssignment(p);
    return (
      !owner ||
      (owner.explicitId
        ? owner.id === String(currentUser.id)
        : owner.name === currentUser.nama)
    );
  });

  const program = accessiblePrograms.find((p) => p.id === selectedProgramId);

  const isLocked = program?.status === "Selesai Dikerjakan";
  const canReport = Boolean(program && !isLocked && currentUser.role === "Operator" && canEditProgram(program, currentUser));
  const programId = program?.id;

  // Verification state (biaya)
  const [costItems, setCostItems] = useState<CostItem[]>([]);
  const [loadingCosts, setLoadingCosts] = useState(false);
  const [verifyDialog, setVerifyDialog] = useState<{
    open: boolean;
    itemId: number;
    decision: "APPROVED" | "REJECTED";
  } | null>(null);

  // The shared program list also changes when another role submits a cost.
  const costRevision = JSON.stringify(program?.costs);
  useEffect(() => {
    if (currentUser.role !== "Admin" || programId === undefined || !onVerifyCost) return;
    let cancelled = false;

    const fetchData = async () => {
      setLoadingCosts(true);
      try {
        const costRes = await programApi.costs(programId);
        if (!cancelled && costRes.data) setCostItems(costRes.data as CostItem[]);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "Gagal memuat data verifikasi";
        if (!cancelled) onNotify(msg, "error");
      } finally {
        if (!cancelled) setLoadingCosts(false);
      }
    };

    void fetchData();
    return () => { cancelled = true; };
  }, [programId, costRevision, currentUser.role, onVerifyCost, onNotify]);

  const handleVerifyOpen = (
    itemId: number,
    decision: "APPROVED" | "REJECTED"
  ) => {
    setVerifyDialog({ open: true, itemId, decision });
  };

  const handleVerifyConfirm = async (rejectionReason?: string) => {
    if (!verifyDialog || !onVerifyCost) return;

    const { itemId, decision } = verifyDialog;
    if (decision === "REJECTED" && !rejectionReason?.trim()) {
      onNotify("Alasan penolakan wajib diisi.", "error");
      return;
    }

    // The dialog keeps the reason available if the decision fails.
    await onVerifyCost(itemId, decision, rejectionReason);
    setVerifyDialog(null);
    onNotify(`Laporan biaya berhasil ${decision === "APPROVED" ? "disetujui" : "ditolak"}.`, "success");
    if (program) {
      try {
        const res = await programApi.costs(program.id);
        if (res.data) setCostItems(res.data as CostItem[]);
      } catch {
        onNotify("Keputusan tersimpan, tetapi daftar biaya gagal dimuat ulang.", "error");
      }
    }
  };

  const handleVerifyCancel = () => {
    setVerifyDialog(null);
  };

  // Form states for progress update
  const [updateDate, setUpdateDate] = useState("");
  const [progressStatus, setProgressStatus] = useState<
    "Belum Dikerjakan" | "Sedang Dikerjakan"
  >(
    program?.status === "Selesai Dikerjakan"
      ? "Sedang Dikerjakan"
      : program?.status || "Sedang Dikerjakan"
  );
  const [progressStage, setProgressStage] = useState("");
  const [realizationInput, setRealizationInput] = useState<string>("0");
  const [updateNote, setUpdateNote] = useState(program?.catatan || "");
  const [photos, setPhotos] = useState<File[]>([]);
  const [progressError, setProgressError] = useState("");
  const [isExporting, setIsExporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const { ask } = useConfirmation();
  const draft = JSON.stringify([updateDate, progressStatus, progressStage, realizationInput, updateNote]);
  const [savedDraft, setSavedDraft] = useState(draft);
  useDirtyForm(canReport && (draft !== savedDraft || photos.length > 0));

  if (!program) {
    return (
      <div role="status" className="text-center py-16 text-[#65778B] bg-white rounded-2xl border border-[#E1E9F0]">
        <p>Kegiatan ini sudah tidak tersedia.</p>
        <button onClick={onBack} className="mt-3 font-semibold text-[#1E4E8C]">Kembali ke Data Kegiatan</button>
      </div>
    );
  }

  const val = roundVolume(Number(realizationInput));
  const cumulative = cumulativeVolume(program.realisasi ?? 0, val);
  const started = program.status === "Sedang Dikerjakan" || cumulative > 0;
  const effectiveStatus = started ? "Sedang Dikerjakan" : progressStatus;
  const handleProgressSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setProgressError("");

    if (isLocked) {
      setProgressError(
        "Kegiatan sudah Selesai Dikerjakan dan terkunci; perubahan tidak dapat disimpan."
      );
      return;
    }

    if (!updateDate || !progressStage.trim() || !updateNote.trim()) {
      setProgressError("Tanggal, tahap pekerjaan, dan keterangan wajib diisi.");
      return;
    }
    if (photos.length === 0) {
      setProgressError(
        "Dokumentasi foto wajib diunggah minimal 1 foto (maksimal 3 foto)."
      );
      return;
    }
    if (!Number.isFinite(val) || Number(realizationInput) < 0 || (Number(realizationInput) > 0 && val === 0)) {
      setProgressError("Nilai progres harus nol atau minimal 0,001.");
      return;
    }
    if (cumulative > roundVolume(program.target)) {
      setProgressError("Realisasi total tidak boleh melebihi target kegiatan.");
      return;
    }

    const progress = {
      tanggal: updateDate,
      status: effectiveStatus,
      tahap: progressStage.trim(),
      realisasi: val,
      catatan: updateNote.trim(),
      photoFiles: photos,
    };
    ask({ title: "Simpan realisasi?", message: `Tambahkan realisasi ${val} ${program.satuan} untuk “${program.nama}”?`,
      confirmLabel: "Ya, Simpan", onConfirm: async () => {
        if (await onSaveProgressProp(progress)) {
          setUpdateDate("");
          setProgressStatus(effectiveStatus);
          setProgressStage("");
          setRealizationInput("0");
          setUpdateNote("");
          setPhotos([]);
          setSavedDraft(JSON.stringify(["", effectiveStatus, "", "0", ""]));
        }
      } });
  };

  const handleTriggerMarkComplete = () => {
    setProgressError("");
    if (isLocked) return;

    if (photos.length === 0) {
      setProgressError(
        "Dokumentasi foto wajib diunggah sebelum kegiatan ditandai selesai (maksimal 3 foto)."
      );
      return;
    }
    if (program.realisasi < program.target) {
      setProgressError("Realisasi fisik belum mencapai target penuh (100%).");
      return;
    }

    ask({ title: "Selesaikan kegiatan?", danger: true,
      message: `“${program.nama}” akan dikunci dan tidak dapat diedit kembali. Isian realisasi yang belum disimpan tidak akan ditambahkan.`,
      confirmLabel: "Ya, Selesaikan", onConfirm: () => onMarkCompleteProp(program, photos) });
  };

  const handleDownloadPdf = async () => {
    setIsExporting(true);
    try {
      const { downloadActivityPdf } = await import("../../utils/activity-export");
      downloadActivityPdf(program, `${currentUser.nama} (${currentUser.role})`);
      onNotify("Detail kegiatan berhasil diunduh dalam format PDF.");
    } catch (error) {
      const details = error instanceof Error ? `: ${error.message}` : "";
      onNotify(`Gagal menyiapkan PDF kegiatan${details}`, "error");
    } finally {
      setIsExporting(false);
    }
  };

  const formatDate = (dateStr: string | undefined) => {
    if (!dateStr) return "-";
    try {
      return new Date(dateStr).toLocaleDateString("id-ID", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      });
    } catch {
      return dateStr;
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <button
          onClick={onBack}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-[#E8F2F8] text-[#1E4E8C] hover:bg-[#D8EAF5] transition mb-3"
        >
          <ArrowLeft className="w-4 h-4" /> Kembali ke Data Kegiatan
        </button>
        <h2 className="text-2xl font-bold text-[#143965]">
          Detail Kegiatan & Pengaturan
        </h2>
        <p className="text-xs sm:text-sm text-[#65778B] mt-0.5">
          {currentUser.role === "Admin"
            ? "Tinjau detail kegiatan dan verifikasi pengajuan biaya operator."
            : "Atur jadwal, target, progres, dan dokumentasi lapangan kegiatan yang ditugaskan kepada Anda."}
        </p>
      </div>

      {isLocked && (
        <div className="bg-[#E7F6ED] border border-[#BCE5CC] rounded-2xl p-4 flex items-center gap-3 text-sm text-[#258050] font-semibold">
          <Lock className="w-5 h-5 shrink-0" />
          <span>
            Kegiatan ini telah dinyatakan <strong>Selesai Dikerjakan</strong> dan
            terkunci secara otomatis. Data telah diarsipkan.
          </span>
        </div>
      )}

      <section className="bg-white rounded-2xl p-6 border border-[#E1E9F0] shadow-xs">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-5 pb-5 border-b border-[#EAF0F4]">
          <div className="flex items-center gap-3 w-full sm:w-auto">
            <label className="text-xs font-bold text-[#35536F] uppercase whitespace-nowrap">
              Pilih Kegiatan:
            </label>
            <Select
              value={program.id}
              onChange={(e) => onSelectProgramId(Number(e.target.value))}
              className="flex-1 sm:w-80 border border-[#CCD9E4] rounded-xl px-3 py-2 text-sm bg-white font-medium text-[#143965]"
            >
              {accessiblePrograms.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nama}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2 w-full sm:w-auto">
            {!isLocked && currentUser.role === "Operator" && (
              <button
                onClick={() => onOpenScheduleModal(program)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold bg-[#1E4E8C] text-white hover:bg-[#143965] transition shadow-xs"
              >
                <Calendar className="w-4 h-4" /> Pengaturan Jadwal & Target
              </button>
            )}
            {canReport && (
              <button
                type="button"
                onClick={() => onOpenCostModal(program)}
                className="inline-flex items-center px-4 py-2.5 rounded-xl text-xs font-bold bg-[#E8F2F8] text-[#1E4E8C] hover:bg-[#D8EAF5] transition"
              >
                Ajukan Biaya
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleDownloadPdf()}
              disabled={isExporting}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold bg-[#E7F6ED] text-[#258050] hover:bg-[#D4EFE0] disabled:opacity-60 disabled:cursor-wait transition border border-[#BCE5CC]"
            >
              <FileDown className="w-4 h-4" />
              {isExporting ? "Menyiapkan..." : "Unduh PDF"}
            </button>
          </div>
        </div>

        <ScheduleMetricsGrid program={program} />

        <ScheduleProgramDetails program={program} />
      </section>

      {canReport && (
        <ScheduleProgressForm
          program={program}
          updateDate={updateDate}
          setUpdateDate={setUpdateDate}
          started={started}
          progressStatus={effectiveStatus}
          setProgressStatus={setProgressStatus}
          progressStage={progressStage}
          setProgressStage={setProgressStage}
          realizationInput={realizationInput}
          setRealizationInput={setRealizationInput}
          updateNote={updateNote}
          setUpdateNote={setUpdateNote}
          photos={photos}
          setPhotos={setPhotos}
          progressError={progressError}
          setProgressError={setProgressError}
          fileInputRef={fileInputRef}
          onSaveProgress={handleProgressSubmit}
          onMarkComplete={handleTriggerMarkComplete}
        />
      )}

      {currentUser.role === "Admin" && (
        <ScheduleVerifySections
          currentUser={currentUser}
          loadingCosts={loadingCosts}
          costItems={costItems}
          onVerifyOpen={handleVerifyOpen}
          formatDate={formatDate}
        />
      )}

      <ConfirmDialog
        open={verifyDialog?.open ?? false}
        title={
          verifyDialog
            ? `Konfirmasi ${verifyDialog.decision === "APPROVED" ? "Persetujuan" : "Penolakan"} Laporan Biaya`
            : "Konfirmasi"
        }
        message={
          verifyDialog
            ? verifyDialog.decision === "APPROVED"
              ? "Apakah Anda yakin ingin menyetujui laporan biaya ini? Data akan diperbarui dan tidak dapat diubah kembali."
              : "Masukkan alasan penolakan laporan biaya ini:"
            : ""
        }
        danger={verifyDialog?.decision === "REJECTED"}
        showReasonInput={verifyDialog?.decision === "REJECTED"}
        onConfirm={handleVerifyConfirm}
        onCancel={handleVerifyCancel}
        confirmLabel={
          verifyDialog?.decision === "APPROVED" ? "Ya, Setujui" : "Tolak"
        }
      />
    </div>
  );
};
