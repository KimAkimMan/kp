"use client";

import { useConfirmation, useDirtyForm } from "@/app/components/ui/ConfirmationProvider";

import { useEffect, useRef, useState } from "react";
import { Program, User, AdviceRecord } from "../../../types";
import {
  calculateSummary,
  isAdviceForOperator,
  statusCount,
  operatorAssignment,
  getProgramYear,
} from "../../../utils/helpers";
import { standardCategories } from "../../../data/initialData";
import { adviceApi, ApiClientError } from "@/lib/api";

export interface UseDashboardReturn {
  isSubmittingAdvice: boolean;
  feedbackNotice: string | null;
  setFeedbackNotice: React.Dispatch<React.SetStateAction<string | null>>;

  // Derived data
  isOperator: boolean;
  isPimpnin: boolean;
  isAdmin: boolean;
  displayPrograms: Program[];
  summary: ReturnType<typeof calculateSummary>;
  activeCount: number;
  doneCount: number;
  availableYears: string[];
  availableCategories: string[];
  filteredDashboardPrograms: Program[];
  operatorAdvice: AdviceRecord[];
  pendingAdvice: AdviceRecord[];
  selectedAdviceProgram: Program | undefined;
  recipientOperator: string;

  // UI states
  dashboardYearFilter: string;
  setDashboardYearFilter: React.Dispatch<React.SetStateAction<string>>;
  dashboardCategoryFilter: string;
  setDashboardCategoryFilter: React.Dispatch<React.SetStateAction<string>>;
  confirmDeleteProgram: Program | null;
  setConfirmDeleteProgram: React.Dispatch<React.SetStateAction<Program | null>>;
  confirmDeleteSurveyId: string | null;
  setConfirmDeleteSurveyId: React.Dispatch<React.SetStateAction<string | null>>;
  adminSearchTerm: string;
  setAdminSearchTerm: React.Dispatch<React.SetStateAction<string>>;
  selectedAdviceProgramId: number | "";
  setSelectedAdviceProgramId: React.Dispatch<React.SetStateAction<number | "">>;
  adviceText: string;
  setAdviceText: React.Dispatch<React.SetStateAction<string>>;
  adviceError: string;
  setAdviceError: React.Dispatch<React.SetStateAction<string>>;
  adviceSectionRef: React.RefObject<HTMLElement | null>;

  // Actions
  handleAdviceSubmit: (e: React.FormEvent) => void;
}

export function useDashboard({
  currentUser,
  programs,
  adviceRecords,
  onAdviceCreated,
  initialAdviceProgramId,
  onClearInitialAdviceProgramId,
}: {
  currentUser: User;
  programs: Program[];
  adviceRecords: AdviceRecord[];
  onAdviceCreated: () => Promise<void>;
  initialAdviceProgramId?: number | null;
  onClearInitialAdviceProgramId?: () => void;
}): UseDashboardReturn {
  const isOperator = currentUser.role === "Operator";
  const isPimpnin = currentUser.role === "Pimpinan";
  const isAdmin = currentUser.role === "Admin";

  const [isSubmittingAdvice, setIsSubmittingAdvice] = useState(false);
  const [feedbackNotice, setFeedbackNotice] = useState<string | null>(null);

  // Filter accessible programs for Operator
  const displayPrograms = isOperator
    ? programs.filter((p) => {
        const owner = operatorAssignment(p);
        return !owner || (owner.explicitId ? owner.id === String(currentUser.id) : owner.name === currentUser.nama);
      })
    : programs;

  const summary = calculateSummary(displayPrograms);
  const activeCount = statusCount(displayPrograms, "Sedang Dikerjakan");
  const doneCount = statusCount(displayPrograms, "Selesai Dikerjakan");

  // Category & Year filter states
  const [dashboardYearFilter, setDashboardYearFilter] = useState("");
  const [dashboardCategoryFilter, setDashboardCategoryFilter] = useState("");

  // Dynamic available years & categories
  const availableYears = Array.from(
    new Set(displayPrograms.map((p) => getProgramYear(p)).filter(Boolean))
  ).sort((a, b) => b.localeCompare(a));

  const availableCategories = Array.from(
    new Set([...standardCategories, ...displayPrograms.map((p) => p.kategori).filter(Boolean)])
  );

  // Filtered programs for dashboard cards
  const filteredDashboardPrograms = displayPrograms.filter((p) => {
    if (dashboardYearFilter && getProgramYear(p) !== dashboardYearFilter) return false;
    if (dashboardCategoryFilter && p.kategori !== dashboardCategoryFilter) return false;
    return true;
  });

  // Admin delete states
  const [confirmDeleteProgram, setConfirmDeleteProgram] = useState<Program | null>(null);
  const [confirmDeleteSurveyId, setConfirmDeleteSurveyId] = useState<string | null>(null);
  const [adminSearchTerm, setAdminSearchTerm] = useState("");

  // Filter advice for Operator
  const operatorAdvice = isOperator
    ? adviceRecords.filter((advice) => isAdviceForOperator(advice, currentUser))
    : [];
  const pendingAdvice = operatorAdvice.filter((a) => a.status === "Belum ditindaklanjuti");
  const [selectedAdviceProgramId, setSelectedAdviceProgramId] = useState<number | "">(
    initialAdviceProgramId || ""
  );
  const [originalSelection] = useState(initialAdviceProgramId || "");
  const [adviceText, setAdviceText] = useState("");
  const [adviceError, setAdviceError] = useState("");
  const adviceSectionRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (initialAdviceProgramId) {
      setTimeout(() => {
        adviceSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 100);
      onClearInitialAdviceProgramId?.();
    }
  }, [initialAdviceProgramId, onClearInitialAdviceProgramId, adviceSectionRef]);

  const selectedAdviceProgram = programs.find((p) => p.id === selectedAdviceProgramId);
  const recipientOperator = selectedAdviceProgram
    ? operatorAssignment(selectedAdviceProgram)?.name || selectedAdviceProgram.operatorPengelola || "Belum ditugaskan"
    : "";

  const { ask } = useConfirmation();
  useDirtyForm(Boolean(adviceText || (selectedAdviceProgramId && selectedAdviceProgramId !== originalSelection)));
  const handleAdviceSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAdviceProgram || !adviceText.trim()) {
      setAdviceError("Kegiatan dan isi saran wajib diisi.");
      return;
    }

    if (!selectedAdviceProgram.operatorPengelolaId) {
      setAdviceError("Tunggu penugasan operator sebelum mengirim arahan.");
      return;
    }

    ask({ title: "Kirim arahan?", message: `Kirim arahan untuk “${selectedAdviceProgram?.nama}”?`,
      confirmLabel: "Ya, Kirim", onConfirm: sendAdvice });
  };

  const sendAdvice = async () => {
    if (!selectedAdviceProgram) return;
    try {
      setIsSubmittingAdvice(true);
      setAdviceError("");
      const operatorId = selectedAdviceProgram?.operatorPengelolaId
        ? Number(selectedAdviceProgram.operatorPengelolaId)
        : null;

      await adviceApi.create({
        idKegiatan: selectedAdviceProgram.id,
        namaKegiatan: selectedAdviceProgram.nama,
        operatorPenerima: recipientOperator,
        operatorId,
        isi: adviceText.trim(),
      });

      // The write succeeded. A failed reload must not prompt a duplicate submission.
      const refreshed = await onAdviceCreated().then(() => true, () => false);
      setSelectedAdviceProgramId("");
      setAdviceText("");
      setFeedbackNotice(refreshed ? "Arahan berhasil dikirim." : "Arahan terkirim. Daftar akan diperbarui saat koneksi pulih.");
      setTimeout(() => setFeedbackNotice(null), 3500);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setAdviceError(err.message);
      } else {
        setAdviceError("Gagal menyimpan saran. Silakan periksa koneksi Anda.");
      }
    } finally {
      setIsSubmittingAdvice(false);
    }
  };

  return {
    isSubmittingAdvice,
    feedbackNotice,
    setFeedbackNotice,

    // Derived data
    isOperator,
    isPimpnin,
    isAdmin,
    displayPrograms,
    summary,
    activeCount,
    doneCount,
    availableYears,
    availableCategories,
    filteredDashboardPrograms,
    operatorAdvice,
    pendingAdvice,
    selectedAdviceProgram,
    recipientOperator,

    // UI states
    dashboardYearFilter,
    setDashboardYearFilter,
    dashboardCategoryFilter,
    setDashboardCategoryFilter,
    confirmDeleteProgram,
    setConfirmDeleteProgram,
    confirmDeleteSurveyId,
    setConfirmDeleteSurveyId,
    adminSearchTerm,
    setAdminSearchTerm,
    selectedAdviceProgramId,
    setSelectedAdviceProgramId,
    adviceText,
    setAdviceText,
    adviceError,
    setAdviceError,
    adviceSectionRef,

    // Actions
    handleAdviceSubmit,
  };
}
