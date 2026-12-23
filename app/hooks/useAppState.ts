"use client";

import { useCallback, useRef, useState } from "react";
import { Program, User, AdviceRecord, PageType, FieldSurvey } from "../types";
import { SurveyStatus } from "@/generated/prisma/enums";
import { ApiClientError, adviceApi, programApi, surveyApi, userApi } from "@/lib/api";
import type { CostSubmission } from "../components/modals/CostModal";
import { createOperationId } from "@/lib/api/operation-id";
import type { CreateProgressInput } from "@/lib/api/types";
import { mapApiProgramToProgram, mapApiSurveyToSurvey } from "../utils/api-mappers";
import { useAppData, type WorkspaceSession } from "./useAppData";
import { operatorAssignment, isAdviceForOperator, isAssignedToCurrentOperator } from "../utils/helpers";
import { getSurveyWorkflow } from "../utils/survey-workflow";
import { missingMeasurements, surveyMeasurements } from "@/modules/surveys/survey-volume";

function isMissingAdvice(error: unknown) {
  return error instanceof ApiClientError && error.status === 404 &&
    (error.code === "ADVICE_NOT_FOUND" || error.code === "NOT_FOUND");
}

export interface UseAppStateReturn {
  // Navigation
  currentPage: PageType;
  setCurrentPage: (p: PageType) => void;
  previousPage: PageType;
  setPreviousPage: (p: PageType) => void;
  sidebarOpen: boolean;
  setSidebarOpen: (v: boolean) => void;
  selectedProgramId: number;
  setSelectedProgramId: (id: number) => void;
  targetAdviceProgramId: number | null;
  setTargetAdviceProgramId: (id: number | null) => void;

  users: User[];
  programs: Program[];
  adviceRecords: AdviceRecord[];
  surveys: FieldSurvey[];
  isRefreshing: boolean;
  refreshFailed: boolean;
  refreshAll: () => Promise<void>;

  // Modals
  userModalOpen: boolean;
  setUserModalOpen: (v: boolean) => void;
  editingUser: User | null;
  setEditingUser: (u: User | null) => void;
  activityModalOpen: boolean;
  setActivityModalOpen: (v: boolean) => void;
  editingActivity: Program | null;
  setEditingActivity: (p: Program | null) => void;
  scheduleModalOpen: boolean;
  setScheduleModalOpen: (v: boolean) => void;
  targetProgramForSchedule: Program | null;
  setTargetProgramForSchedule: (p: Program | null) => void;
  costModalOpen: boolean;
  setCostModalOpen: (v: boolean) => void;
  targetProgramForCost: Program | null;
  setTargetProgramForCost: (p: Program | null) => void;

  // Actions
  showToast: (message: string, type?: "success" | "error") => void;
  handleViewProgram: (id: number) => void;
  handleViewMasterActivity: (id: number) => void;
  handleNavigateSchedulePage: (id: number) => void;
  handleClaimProgram: (id: number) => Promise<void>;
  handleAcceptAssignment: (programId: number, assignmentId: number) => Promise<void>;
  handleReleaseAssignment: (programId: number, assignmentId: number) => Promise<void>;
  handleDeleteAssignment: (programId: number, assignmentId: number) => Promise<void>;
  handleSaveUser: (userData: Partial<User>) => Promise<void>;
  handleDeleteUser: (user: User) => Promise<void>;
  handleResetPassword: (userId: number, newPassword: string) => Promise<void>;
  handleDeleteActivity: (program: Program) => Promise<void>;
  handleSaveActivity: (data: Partial<Program>) => Promise<void>;
  handleSaveSurvey: (survey: FieldSurvey, photoFile?: File) => Promise<void>;
  handleDeleteSurvey: (id: string) => Promise<void>;
  handleVerifySurvey: (survey: FieldSurvey) => Promise<void>;
  handleRejectSurvey: (survey: FieldSurvey, reason?: string) => Promise<void>;
  handleRequestRevision: (survey: FieldSurvey, reason?: string) => Promise<void>;
  handleCreateProgramFromSurvey: (survey: FieldSurvey, customData?: Partial<Program>) => Promise<boolean>;
  handleSaveSchedule: (data: Partial<Program>) => Promise<void>;
  handleSaveProgress: (progressData: {
    tanggal: string;
    status: "Belum Dikerjakan" | "Sedang Dikerjakan";
    tahap: string;
    realisasi: number;
    catatan: string;
    photoFiles: File[];
  }) => Promise<boolean>;
  handleMarkComplete: (program: Program, photos: File[]) => Promise<void>;
  handleVerifyCost: (costId: number, decision: "APPROVED" | "REJECTED", rejectionReason?: string) => Promise<void>;
  handleSaveCost: (costData: CostSubmission) => Promise<void>;
  handleUpdateAdviceStatus: (id: string) => Promise<void>;
  handleDeleteAdvice: (id: string) => Promise<void>;
  refreshAdvice: () => Promise<void>;
  pendingNotificationCount: number;
  toast: { message: string | null; type?: "success" | "error" };
  setToast: (v: { message: string | null; type?: "success" | "error" }) => void;
}

export function useAppState(session: WorkspaceSession & {
  initialProgramId?: number;
  welcome?: boolean;
}): UseAppStateReturn {
  const { currentUser } = session;
  const [currentPage, setCurrentPage] = useState<PageType>("dashboard");
  const [previousPage, setPreviousPage] = useState<PageType>("programs");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [selectedProgramId, setSelectedProgramId] = useState(session.initialProgramId ?? 1);
  const [targetAdviceProgramId, setTargetAdviceProgramId] = useState<number | null>(null);

  const [toast, setToast] = useState<{ message: string | null; type?: "success" | "error" }>({
    message: session.welcome ? `Selamat datang kembali, ${currentUser.nama}!` : null,
  });
  const showToast = useCallback((message: string, type: "success" | "error" = "success") => {
    setToast({ message, type });
  }, []);

  const {
    users, programs, adviceRecords, surveys, refreshAll, isRefreshing, refreshFailed,
    refreshPrograms, syncSavedProgram, refreshUsers, refreshSurveys, syncSavedSurvey, refreshAdvice, removeAdviceFromList,
  } = useAppData(session);

  // Modals state
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [activityModalOpen, setActivityOpen] = useState(false);
  const pendingActivity = useRef<{ kode: string; idempotencyKey: string; payload: string } | null>(null);
  const setActivityModalOpen = useCallback((open: boolean) => {
    if (!open) pendingActivity.current = null;
    setActivityOpen(open);
  }, []);
  const [editingActivity, setEditingActivity] = useState<Program | null>(null);
  const activitySubmitInFlight = useRef(false);
  const [scheduleModalOpen, setScheduleModalOpen] = useState(false);
  const [targetProgramForSchedule, setTargetProgramForSchedule] = useState<Program | null>(null);
  const [costModalOpen, setCostModalOpen] = useState(false);
  const [targetProgramForCost, setTargetProgramForCost] = useState<Program | null>(null);

  // Handlers
  // A failed link/photo step must retry the already created row, not create a duplicate.
  const savedSurveyIds = useRef(new Map<string, string>());
  const savedSurveyPhotos = useRef(new WeakMap<File, string>());
  const handleSaveSurvey = async (survey: FieldSurvey, photoFile?: File) => {
    const kondisiMap: Record<FieldSurvey["kondisi"], "BAIK" | "RUSAK_RINGAN" | "RUSAK_SEDANG" | "RUSAK_BERAT"> = {
      Baik: "BAIK",
      "Rusak Ringan": "RUSAK_RINGAN",
      "Rusak Sedang": "RUSAK_SEDANG",
      "Rusak Berat": "RUSAK_BERAT",
    };
    const urgensiMap: Record<FieldSurvey["tingkatUrgensi"], "RENDAH" | "SEDANG" | "TINGGI_MENDESAK"> = {
      Rendah: "RENDAH",
      Sedang: "SEDANG",
      "Tinggi / Mendesak": "TINGGI_MENDESAK",
    };
    const status = survey.status === "Data Lengkap" ? SurveyStatus.SELESAI_SURVEY : SurveyStatus.DRAFT;
    const tanggal = survey.tanggal;
    const idempotencyKey = `${survey.kodeSurvey}|${tanggal}`;
    const savedId = savedSurveyIds.current.get(survey.id) ?? survey.id;
    const previous = surveys.find((s) => s.id === savedId);
    const exists = savedSurveyIds.current.has(survey.id) || !!previous;
    const submitting = status === SurveyStatus.SELESAI_SURVEY;
    const newLink = survey.associatedProgramId != null && survey.associatedProgramId !== previous?.associatedProgramId;
    const staged = submitting && (!!photoFile || newLink);
    const initialStatus = staged ? SurveyStatus.DRAFT : status;
    const statusChanged = previous?.status !== (initialStatus === SurveyStatus.DRAFT ? "Data Belum Lengkap" : "Data Lengkap");
    const input = {
      kodeSurvey: survey.kodeSurvey,
      tanggal,
      surveyor: survey.surveyor,
      namaKegiatan: survey.namaKegiatan,
      kategori: survey.kategori,
      kecamatan: survey.kecamatan,
      desaKelurahan: survey.desaKelurahan,
      detailLokasi: survey.detailLokasi,
      koordinat: survey.koordinat || null,
      kondisi: kondisiMap[survey.kondisi],
      panjang: survey.panjang ?? null,
      lebar: survey.lebar ?? null,
      tinggi: survey.tinggi ?? null,
      luasVolume: survey.luasVolume ?? null,
      satuan: survey.satuan || null,
      tipeKonstruksi: survey.tipeKonstruksi || null,
      estimasiBiaya: survey.estimasiBiaya ?? null,
      tingkatUrgensi: urgensiMap[survey.tingkatUrgensi],
      uraianTemuan: survey.uraianTemuan,
      rekomendasi: survey.rekomendasi,
      kontakPendamping: survey.kontakPendamping || null,
    };
    let saved: FieldSurvey | undefined;
    try {
      // An unchanged completeness selection must preserve PERLU_REVISI and MENUNGGU_VERIFIKASI.
      const response = exists
        ? await surveyApi.update(savedId, { ...input, ...(statusChanged && { status: initialStatus }) })
        : await surveyApi.create({
            ...input, status: initialStatus, surveyorId: survey.surveyorId ? Number(survey.surveyorId) : undefined,
          }, { idempotencyKey });
      saved = mapApiSurveyToSurvey(response.data);
      if (!exists) savedSurveyIds.current.set(survey.id, saved.id);
      if (newLink && survey.associatedProgramId != null) {
        const links = await surveyApi.links(saved.id);
        const linked = links.data.some((link) =>
          typeof link === "object" && link !== null && "programId" in link &&
          Number(link.programId) === survey.associatedProgramId
        );
        if (!linked) {
          await surveyApi.link(saved.id, { programId: survey.associatedProgramId, relationType: "RELATED" });
        }
      }
      if (photoFile && savedSurveyPhotos.current.get(photoFile) !== saved.id) {
        await surveyApi.uploadPhoto(saved.id, photoFile);
        savedSurveyPhotos.current.set(photoFile, saved.id);
        saved.foto = true;
      }
      // Submit only after all selected evidence is saved, including a replayed draft POST.
      if (staged || (submitting && !exists && saved.workflowStatus === "DRAFT")) {
        const submitted = await surveyApi.update(saved.id, { ...input, status });
        saved = mapApiSurveyToSurvey(submitted.data);
      }
      if (submitting && !getSurveyWorkflow(saved).canVerify) {
        throw new Error("survey belum masuk antrean verifikasi. Periksa status dan catatan admin sebelum mengajukan ulang.");
      }
      savedSurveyIds.current.delete(survey.id);
    } catch (error) {
      if (saved) {
        const reason = error instanceof Error ? error.message : "Asosiasi kegiatan atau unggahan foto gagal.";
        const message = (staged ? "Draf tersimpan. Pengajuan belum terkonfirmasi. " : "Survey tersimpan, tetapi ") + reason;
        showToast(message, "error");
        throw new Error(message, { cause: error });
      }
      showToast(error instanceof ApiClientError ? error.message : "Survey gagal disimpan.", "error");
      throw error;
    } finally {
      if (saved) await syncSavedSurvey(saved);
    }
    if (getSurveyWorkflow(saved).canVerify) {
      showToast("Survey " + saved.kodeSurvey + " tersimpan dan menunggu verifikasi admin.");
    } else if (saved.workflowStatus === "PERLU_REVISI") {
      showToast("Perubahan tersimpan. Pilih Data Lengkap untuk mengajukan ulang survey.");
    } else {
      showToast("Draf survey " + saved.kodeSurvey + " tersimpan.");
    }
  };

  const handleDeleteSurvey = async (id: string) => {
    try {
      await surveyApi.remove(id);
      await refreshSurveys();
      showToast("Data survey berhasil dihapus.");
    } catch (error) {
      showToast(error instanceof ApiClientError ? error.message : "Survey gagal dihapus.", "error");
    }
  };

  const handleViewProgram = (id: number) => {
    setSelectedProgramId(id);
    setPreviousPage(currentPage === "detail" ? "programs" : currentPage);
    setCurrentPage("detail");
  };

  const handleViewMasterActivity = (id: number) => {
    setSelectedProgramId(id);
    setCurrentPage("masteractivitydetail");
  };

  const handleNavigateSchedulePage = (id: number) => {
    setSelectedProgramId(id);
    setCurrentPage("schedule");
  };

  const handleClaimProgram = async (id: number) => {
    if (currentUser.role !== "Operator") return;
    const target = programs.find((p) => p.id === id);
    if (!target) return;
    const owner = operatorAssignment(target);
    if (owner && !isAssignedToCurrentOperator(target, currentUser)) {
      showToast("Kegiatan ini telah diambil oleh Operator lain.", "error");
      return;
    }
    try {
      await programApi.claim(id);
      await refreshPrograms();
      showToast("Kegiatan berhasil diambil. Anda dapat melengkapi datanya.");
      const claimed = (await programApi.get(id)).data;
      setTargetProgramForSchedule(
        mapApiProgramToProgram(claimed as unknown as Record<string, unknown>),
      );
      setScheduleModalOpen(true);
    } catch (error) {
      showToast(error instanceof ApiClientError ? error.message : "Kegiatan gagal diambil.", "error");
    }
  };

  const handleAcceptAssignment = async (programId: number, assignmentId: number) => {
    if (currentUser.role !== "Operator") return;
    try {
      await programApi.acceptAssignment(programId, assignmentId);
      await refreshPrograms();
      showToast("Penugasan diterima. Anda dapat mengedit kegiatan ini.");
    } catch (error) {
      showToast(error instanceof ApiClientError ? error.message : "Gagal menerima penugasan.", "error");
    }
  };

  const handleReleaseAssignment = async (programId: number, assignmentId: number) => {
    try {
      await programApi.releaseAssignment(programId, assignmentId);
      await refreshPrograms();
      showToast("Penugasan dilepas. Kegiatan tersedia untuk Operator lain.");
    } catch (error) {
      showToast(error instanceof ApiClientError ? error.message : "Gagal melepas penugasan.", "error");
    }
  };

  const handleDeleteAssignment = async (programId: number, assignmentId: number) => {
    if (currentUser.role !== "Admin") return;
    try {
      await programApi.removeAssignment(programId, assignmentId);
      await refreshPrograms();
      showToast("Penugasan berhasil dihapus.");
    } catch (error) {
      showToast(error instanceof ApiClientError ? error.message : "Gagal menghapus penugasan.", "error");
    }
  };

  const handleSaveUser = async (userData: Partial<User>) => {
    const password = userData.password;
    if (!editingUser && (!password || password.length < 8)) {
      showToast("Password pengguna baru minimal 8 karakter.", "error");
      return;
    }
    if (password && password.length < 8) {
      showToast("Password minimal 8 karakter.", "error");
      return;
    }
    try {
      if (editingUser) {
        await userApi.update(editingUser.id, {
          nama: userData.nama,
          email: userData.email,
          role: userData.role,
          ...(userData.password ? { password: userData.password } : {}),
        });
        showToast("Data pengguna berhasil diperbarui.");
      } else {
        await userApi.create({
          nama: userData.nama || "",
          email: userData.email || "",
          role: userData.role || "Operator",
          password: userData.password!,
        });
        showToast("Pengguna baru berhasil ditambahkan.");
      }
      await refreshUsers();
      setUserModalOpen(false);
      setEditingUser(null);
    } catch (error) {
      showToast(error instanceof ApiClientError ? error.message : "Pengguna gagal disimpan.", "error");
    }
  };

  const handleDeleteUser = async (user: User) => {
    try {
      await userApi.remove(user.id);
      await refreshUsers();
      showToast(`Pengguna ${user.nama} berhasil dihapus.`);
    } catch (error) {
      showToast(error instanceof ApiClientError ? error.message : "Pengguna gagal dihapus.", "error");
    }
  };

  const handleResetPassword = async (userId: number, newPassword: string) => {
    try {
      await userApi.resetPassword(userId, newPassword);
      await refreshUsers();
      showToast("Password pengguna berhasil diubah.");
    } catch (error) {
      showToast(error instanceof ApiClientError ? error.message : "Gagal mengubah password.", "error");
      throw error;
    }
  };

  const handleDeleteActivity = async (program: Program) => {
    try {
      await programApi.remove(program.id);
      await refreshPrograms();
      showToast(`Kegiatan "${program.nama}" berhasil dihapus dari Master Kegiatan.`);
    } catch (error) {
      showToast(error instanceof ApiClientError ? error.message : "Kegiatan gagal dihapus.", "error");
    }
  };

  const handleSaveActivity = async (data: Partial<Program>) => {
    if (activitySubmitInFlight.current) return;
    activitySubmitInFlight.current = true;
    try {
      if (editingActivity) {
        await programApi.update(editingActivity.id, {
          nama: data.nama,
          namaKegiatan: data.nama,
          kategori: data.kategori,
          lokasi: data.lokasi,
          kecamatan: data.kecamatan,
          desaKelurahan: data.desaKelurahan,
          detailLokasi: data.detailLokasi,
          pagu: data.pagu,
          satuan: data.satuan,
          assignmentNotes: data.assignmentNotes,
          operatorPengelola: data.operatorPengelola,
          operatorPengelolaId: data.operatorPengelolaId === null
            ? null
            : data.operatorPengelolaId === undefined
              ? undefined
              : Number(data.operatorPengelolaId),
        });
        const refreshed = await refreshPrograms().then(() => true, () => false);
        showToast(refreshed ? "Master kegiatan berhasil diperbarui." : "Perubahan tersimpan. Muat ulang daftar kegiatan.");
      } else {
        const input = {
          nama: data.nama || "",
          namaKegiatan: data.nama || "",
          kategori: data.kategori || "Jalan Lingkungan",
          lokasi: data.lokasi || "Kabupaten Kuningan",
          kecamatan: data.kecamatan ?? null,
          desaKelurahan: data.desaKelurahan ?? null,
          detailLokasi: data.detailLokasi ?? null,
          operatorPengelola: data.operatorPengelola ?? null,
          operatorPengelolaId: data.operatorPengelolaId ? Number(data.operatorPengelolaId) : null,
          periode: data.periode?.trim() ?? "",
          satuan: data.satuan || "Unit",
          target: data.target ?? 0,
          ...(data.pagu !== undefined && data.pagu !== null ? { pagu: data.pagu } : {}),
        };
        // Keep the same unique code for this form even if the first response is lost.
        // An edit requires a fresh cache key so it cannot replay an older payload.
        const payload = JSON.stringify(input);
        const pending = pendingActivity.current;
        const kode = pending?.kode ?? "PKP-" + createOperationId();
        const idempotencyKey = pending?.payload === payload ? pending.idempotencyKey : createOperationId();
        pendingActivity.current = { kode, payload, idempotencyKey };
        const { data: result } = await programApi.create({ kode, ...input }, { idempotencyKey });
        if (!result.created || result.program.kode !== kode || result.program.operatorPengelolaId !== input.operatorPengelolaId) {
          showToast("Hasil penugasan berbeda dari permintaan. Periksa kembali daftar kegiatan.", "error");
          return;
        }
        await syncSavedProgram(mapApiProgramToProgram(result.program));
        showToast(result.program.operatorPengelolaId
          ? "Master kegiatan baru berhasil ditugaskan."
          : "Master kegiatan baru berhasil tersedia untuk Operator.");
      }
      setActivityModalOpen(false);
      setEditingActivity(null);
    } catch (error) {
      showToast(error instanceof ApiClientError ? error.message : "Master kegiatan gagal disimpan.", "error");
    } finally {
      activitySubmitInFlight.current = false;
    }
  };

  const handleVerifySurvey = async (survey: FieldSurvey) => {
    try {
      const response = await surveyApi.verify(survey.id, survey.updatedAt ?? "");
      await syncSavedSurvey(mapApiSurveyToSurvey(response.data));
      showToast(`Survey ${survey.kodeSurvey} berhasil diverifikasi.`);
    } catch (error) {
      if (error instanceof ApiClientError && error.code === "SURVEY_CHANGED") await refreshSurveys().catch(() => undefined);
      showToast(error instanceof ApiClientError ? error.message : "Verifikasi survey gagal.", "error");
    }
  };

  const handleRejectSurvey = async (survey: FieldSurvey, reason?: string) => {
    if (!reason || !reason.trim()) {
      showToast("Alasan penolakan wajib diisi.", "error");
      return;
    }
    try {
      const response = await surveyApi.review(survey.id, "DITOLAK", survey.updatedAt ?? "", reason.trim());
      await syncSavedSurvey(mapApiSurveyToSurvey(response.data));
      showToast(`Survey ${survey.kodeSurvey} telah ditolak.`);
    } catch (error) {
      if (error instanceof ApiClientError && error.code === "SURVEY_CHANGED") await refreshSurveys().catch(() => undefined);
      throw new Error(error instanceof ApiClientError ? error.message : "Penolakan survey gagal.");
    }
  };

  const handleRequestRevision = async (survey: FieldSurvey, reason?: string) => {
    if (!reason || !reason.trim()) {
      showToast("Alasan revisi wajib diisi.", "error");
      return;
    }
    try {
      const response = await surveyApi.review(survey.id, "PERLU_REVISI", survey.updatedAt ?? "", reason.trim());
      await syncSavedSurvey(mapApiSurveyToSurvey(response.data));
      showToast(`Survey ${survey.kodeSurvey} diminta revisi.`);
    } catch (error) {
      if (error instanceof ApiClientError && error.code === "SURVEY_CHANGED") await refreshSurveys().catch(() => undefined);
      throw new Error(error instanceof ApiClientError ? error.message : "Permintaan revisi gagal.");
    }
  };

  const handleCreateProgramFromSurvey = async (survey: FieldSurvey, customData?: Partial<Program>) => {
    const workflow = getSurveyWorkflow(survey);
    if (!workflow.isVerified || workflow.isConverted) {
      showToast("Survey harus sudah diverifikasi dan belum dikonversi sebelum dijadikan kegiatan.", "error");
      return false;
    }
    const measurements = surveyMeasurements(survey);
    if (measurements.luasVolume == null) {
      showToast(missingMeasurements, "error");
      return false;
    }
    const newKode = "PKP-" + createOperationId();
    try {
      await surveyApi.convert(survey.id, {
        kode: newKode,
        nama: customData?.nama || survey.namaKegiatan,
        // Periode diisi operator; kode tetap stabil saat periode dikoreksi.
        periode: customData?.periode?.trim() ?? "",
        satuan: measurements.satuan,
        target: measurements.luasVolume,
        pagu: customData?.pagu ?? survey.estimasiBiaya ?? 0,
        operatorPengelolaId: customData?.operatorPengelolaId ? Number(customData.operatorPengelolaId) : null,
      });
      const refresh = await Promise.allSettled([refreshPrograms(), refreshSurveys()]);
      if (refresh.some(result => result.status === "rejected")) {
        showToast("Kegiatan berhasil dibuat. Muat ulang untuk memperbarui daftar.", "error");
      } else {
        showToast(`Kegiatan baru dari survey "${survey.namaKegiatan}" berhasil dibuat di Master Kegiatan!`);
      }
      setCurrentPage("masteractivities");
      return true;
    } catch (error) {
      showToast(error instanceof ApiClientError ? error.message : "Konversi survey gagal.", "error");
      return false;
    }
  };

  const handleSaveSchedule = async (data: Partial<Program>) => {
    if (!targetProgramForSchedule) return;
    try {
      await programApi.update(targetProgramForSchedule.id, {
        nama: data.nama,
        namaKegiatan: data.namaKegiatan,
        kategori: data.kategori,
        lokasi: data.lokasi,
        kecamatan: data.kecamatan,
        desaKelurahan: data.desaKelurahan,
        detailLokasi: data.detailLokasi,
        satuan: data.satuan,
        target: data.target,
        targetAwal: data.targetAwal,
        targetVolume: data.targetVolume,
        targetChangeReason: data.targetChangeReason,
        pagu: data.pagu,
        penyedia: data.penyedia,
        direktur: data.direktur,
        nilaiKontrak: data.nilaiKontrak,
        noKontrak: data.noKontrak,
        periode: data.periode,
        jadwal: data.jadwal,
        lebarJalan: data.lebarJalan,
        panjang: data.panjang,
        tinggi: data.tinggi,
        kondisiJalan: data.kondisiJalan,
        tanggalMulai: data.tanggalMulai,
        tanggalSelesai: data.tanggalSelesai,
      });
      await refreshPrograms();
      showToast("Data kegiatan dan target berhasil disimpan.");
      setScheduleModalOpen(false);
      setTargetProgramForSchedule(null);
    } catch (error) {
      const apiErr = error as ApiClientError;
      // Jika 403/409 karena program belum di-claim oleh operator, klaim dulu lalu coba ulang simpan.
      if (
        currentUser.role === "Operator" &&
        (apiErr.status === 403 || apiErr.status === 409) &&
        !operatorAssignment(targetProgramForSchedule)
      ) {
        try {
          await programApi.claim(targetProgramForSchedule.id);
          await refreshPrograms();

          // Coba ulang update setelah klaim
          await programApi.update(targetProgramForSchedule.id, {
            nama: data.nama,
            namaKegiatan: data.namaKegiatan,
            kategori: data.kategori,
            lokasi: data.lokasi,
            kecamatan: data.kecamatan,
            desaKelurahan: data.desaKelurahan,
            detailLokasi: data.detailLokasi,
            satuan: data.satuan,
            target: data.target,
            targetAwal: data.targetAwal,
            targetVolume: data.targetVolume,
            targetChangeReason: data.targetChangeReason,
            pagu: data.pagu,
            penyedia: data.penyedia,
            direktur: data.direktur,
            nilaiKontrak: data.nilaiKontrak,
            noKontrak: data.noKontrak,
            periode: data.periode,
            jadwal: data.jadwal,
            lebarJalan: data.lebarJalan,
            panjang: data.panjang,
            tinggi: data.tinggi,
            kondisiJalan: data.kondisiJalan,
            tanggalMulai: data.tanggalMulai,
            tanggalSelesai: data.tanggalSelesai,
          });
          await refreshPrograms();
          showToast("Data kegiatan dan target berhasil disimpan.");
          setScheduleModalOpen(false);
          setTargetProgramForSchedule(null);
          return;
        } catch (claimErr) {
          showToast(
            claimErr instanceof ApiClientError
              ? claimErr.message
              : "Kegiatan gagal diambil dan data gagal disimpan.",
            "error",
          );
          return;
        }
      }
      showToast(
        error instanceof ApiClientError ? error.message : "Data kegiatan gagal disimpan.",
        "error",
      );
    }
  };

  // Keep the exact uploaded drafts and operation ID until the server confirms
  // the write. A dropped POST response must not cause a second upload/report.
  const pendingReport = useRef<{
    programId: number;
    payload: string;
    photos: File[];
    storageKey: string;
    idempotencyKey: string;
  } | null>(null);
  const reporting = useRef(false);

  const submitReport = async (programId: number, photos: File[], progress?: CreateProgressInput) => {
    if (reporting.current) return false;
    if (!photos.length || photos.length > 3) {
      showToast("Pilih satu sampai tiga foto dokumentasi.", "error");
      return false;
    }
    reporting.current = true;
    const payload = JSON.stringify(progress ?? null);
    try {
      let pending = pendingReport.current;
      if (!pending || pending.programId !== programId || pending.payload !== payload ||
          pending.photos.length !== photos.length || photos.some((photo, i) => photo !== pending?.photos[i])) {
        if (pending) {
          pendingReport.current = null;
          await programApi.discardProgressPhotos(pending.programId, pending.storageKey.split(","));
        }
        const { storageKey } = await programApi.uploadProgressPhotos(programId, photos);
        pending = { programId, payload, photos, storageKey, idempotencyKey: createOperationId() };
        pendingReport.current = pending;
      }
      const attachments = { foto: true, storageKey: pending.storageKey };
      const options = { idempotencyKey: pending.idempotencyKey };
      const saved = progress
        ? (await programApi.addProgress(programId, { ...progress, ...attachments }, undefined, options)).data.program
        : (await programApi.complete(programId, attachments, options)).data;
      pendingReport.current = null;
      void syncSavedProgram(mapApiProgramToProgram(saved));
      showToast(progress ? "Realisasi berhasil disimpan." : "Kegiatan ditandai selesai dan status telah dikunci.");
      return true;
    } catch (error) {
      const pending = pendingReport.current;
      if (pending && error instanceof ApiClientError && [400, 409].includes(error.status) &&
          error.code !== "IDEMPOTENCY_IN_PROGRESS") {
        pendingReport.current = null;
        await programApi.discardProgressPhotos(pending.programId, pending.storageKey.split(","));
      }
      const message = pendingReport.current && !(error instanceof ApiClientError && error.status < 500)
        ? "Penyimpanan belum terkonfirmasi. Coba simpan ulang tanpa mengubah isian atau foto."
        : error instanceof Error ? error.message : "Gagal mengunggah dokumentasi.";
      showToast(message, "error");
      return false;
    } finally {
      reporting.current = false;
    }
  };

  const handleSaveProgress: UseAppStateReturn["handleSaveProgress"] = async (data) => {
    const program = programs.find((p) => p.id === selectedProgramId);
    if (!program) {
      showToast("Program tidak ditemukan.", "error");
      return false;
    }
    return submitReport(program.id, data.photoFiles, {
      tanggal: data.tanggal,
      tahap: data.tahap,
      nilai: data.realisasi,
      satuan: program.satuan || "Unit",
      keterangan: data.catatan,
      status: data.status === "Sedang Dikerjakan" ? "SEDANG_DIKERJAKAN" : "BELUM_DIKERJAKAN",
    });
  };

  const handleMarkComplete = async (program: Program, photos: File[]) => {
    await submitReport(program.id, photos);
  };

  const handleVerifyCost = useCallback(async (costId: number, decision: "APPROVED" | "REJECTED", rejectionReason?: string) => {
    await programApi.verifyCost(costId, { decision, rejectionReason });
    await refreshPrograms().catch(() => showToast("Keputusan biaya tersimpan. Muat ulang daftar kegiatan."));
  }, [refreshPrograms, showToast]);

  const handleSaveCost = async (costData: CostSubmission) => {
    if (!targetProgramForCost) return;
    await programApi.addCost(targetProgramForCost.id, {
      tanggal: costData.tanggal,
      uraian: costData.tahap + ": " + costData.uraian,
      nominal: costData.nominal,
    }, { idempotencyKey: costData.idempotencyKey, proof: costData.proof });
    setCostModalOpen(false);
    setTargetProgramForCost(null);
    const refreshed = await refreshPrograms().then(() => true, () => false);
    showToast(refreshed ? "Biaya diajukan dan menunggu verifikasi Admin." : "Biaya sudah diajukan. Muat ulang daftar kegiatan.");
  };

  const handleDeleteAdvice = async (id: string) => {
    if (currentUser.role !== "Pimpinan") {
      throw new Error("Hanya Pimpinan yang dapat menghapus arahan.");
    }
    try {
      await adviceApi.remove(id);
    } catch (error) {
      if (isMissingAdvice(error)) {
        removeAdviceFromList(id);
        showToast("Arahan ini sudah dihapus.");
        return;
      }
      if (error instanceof ApiClientError) throw error;
      throw new Error("Gagal menghapus arahan. Periksa koneksi Anda dan coba lagi.");
    }
    removeAdviceFromList(id);
    showToast("Arahan berhasil dihapus.");
  };

  const handleUpdateAdviceStatus = async (id: string) => {
    try {
      await adviceApi.updateStatus(id, "SUDAH_DITINDAKLANJUTI");
      await refreshAdvice();
      showToast("Status arahan pimpinan berhasil diperbarui.");
    } catch (error) {
      if (isMissingAdvice(error)) {
        removeAdviceFromList(id);
        showToast("Arahan ini sudah dihapus oleh Pimpinan.", "error");
        return;
      }
      showToast(error instanceof ApiClientError ? error.message : "Status arahan gagal diperbarui.", "error");
    }
  };

  const pendingNotificationCount =
    currentUser.role === "Operator"
      ? adviceRecords.filter((a) =>
          isAdviceForOperator(a, currentUser) &&
          a.status === "Belum ditindaklanjuti"
        ).length
      : 0;

  return {
    currentPage, setCurrentPage,
    previousPage, setPreviousPage,
    sidebarOpen, setSidebarOpen,
    selectedProgramId, setSelectedProgramId,
    targetAdviceProgramId, setTargetAdviceProgramId,
    users, programs, adviceRecords, surveys, refreshAll, isRefreshing, refreshFailed,
    userModalOpen, setUserModalOpen,
    editingUser, setEditingUser,
    activityModalOpen, setActivityModalOpen,
    editingActivity, setEditingActivity,
    scheduleModalOpen, setScheduleModalOpen,
    targetProgramForSchedule, setTargetProgramForSchedule,
    costModalOpen, setCostModalOpen,
    targetProgramForCost, setTargetProgramForCost,
    showToast,
    handleViewProgram,
    handleViewMasterActivity,
    handleNavigateSchedulePage,
    handleClaimProgram,
    handleAcceptAssignment,
    handleReleaseAssignment,
    handleDeleteAssignment,
    handleSaveUser,
    handleDeleteUser,
    handleResetPassword,
    handleDeleteActivity,
    handleSaveActivity,
    handleSaveSurvey,
    handleDeleteSurvey,
    handleVerifySurvey,
    handleRejectSurvey,
    handleRequestRevision,
    handleCreateProgramFromSurvey,
    handleSaveSchedule,
    handleSaveProgress,
    handleMarkComplete,
    handleVerifyCost,
    handleSaveCost,
    handleUpdateAdviceStatus,
    handleDeleteAdvice,
    refreshAdvice,
    pendingNotificationCount,
    toast, setToast,
  };
}
