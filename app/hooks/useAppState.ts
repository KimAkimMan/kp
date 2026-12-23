"use client";

import { useCallback, useRef, useState } from "react";
import { Program, User, AdviceRecord, PageType, FieldSurvey } from "../types";
import { SurveyStatus } from "@/generated/prisma/enums";
import { ApiClientError, adviceApi, programApi, surveyApi, userApi, apiClient } from "@/lib/api";
import type { ApiResponse } from "@/lib/api/client";
import { mapApiProgramToProgram, mapApiSurveyToSurvey } from "../utils/api-mappers";
import { useAppData, type WorkspaceSession } from "./useAppData";
import { operatorAssignment, isAdviceForOperator, isAssignedToCurrentOperator } from "../utils/helpers";
import { getSurveyWorkflow } from "../utils/survey-workflow";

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
    hasPhoto: boolean;
    fotoUrls?: string[];
    photoFiles?: File[];
  }) => Promise<boolean>;
  handleMarkComplete: (program: Program, hasPhoto: boolean) => Promise<void>;
  handleVerifyCost: (costId: number, decision: "APPROVED" | "REJECTED", rejectionReason?: string) => Promise<void>;
  handleSaveCost: (costData: { tanggal: string; tahap: string; uraian: string; nominal: number; hasProof: boolean }) => Promise<void>;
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
    refreshPrograms, refreshUsers, refreshSurveys, syncSavedSurvey, refreshAdvice, removeAdviceFromList,
  } = useAppData(session);

  // Modals state
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [activityModalOpen, setActivityModalOpen] = useState(false);
  const [editingActivity, setEditingActivity] = useState<Program | null>(null);
  const activitySubmitInFlight = useRef(false);
  const [scheduleModalOpen, setScheduleModalOpen] = useState(false);
  const [targetProgramForSchedule, setTargetProgramForSchedule] = useState<Program | null>(null);
  const [costModalOpen, setCostModalOpen] = useState(false);
  const [targetProgramForCost, setTargetProgramForCost] = useState<Program | null>(null);

  // Handlers
  // A failed link/photo step must retry the already created row, not create a duplicate.
  const savedSurveyIds = useRef(new Map<string, string>());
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
    const parsedDate = survey.tanggal ? new Date(survey.tanggal) : new Date();
    const tanggal = Number.isNaN(parsedDate.getTime())
      ? new Date().toISOString().slice(0, 10)
      : parsedDate.toISOString().slice(0, 10);
    const idempotencyKey = `${survey.kodeSurvey}|${tanggal}`;
    const savedId = savedSurveyIds.current.get(survey.id) ?? survey.id;
    const previous = surveys.find((s) => s.id === savedId);
    const exists = savedSurveyIds.current.has(survey.id) || !!previous;
    const input = {
      kodeSurvey: survey.kodeSurvey,
      tanggal,
      surveyor: survey.surveyor,
      namaKegiatan: survey.namaKegiatan,
      kategori: survey.kategori,
      kecamatan: survey.kecamatan,
      desaKelurahan: survey.desaKelurahan,
      detailLokasi: survey.detailLokasi,
      koordinat: survey.koordinat,
      kondisi: kondisiMap[survey.kondisi],
      panjang: survey.panjang,
      lebar: survey.lebar,
      tinggi: survey.tinggi,
      luasVolume: survey.luasVolume,
      satuan: survey.satuan,
      tipeKonstruksi: survey.tipeKonstruksi,
      estimasiBiaya: survey.estimasiBiaya,
      tingkatUrgensi: urgensiMap[survey.tingkatUrgensi],
      uraianTemuan: survey.uraianTemuan,
      rekomendasi: survey.rekomendasi,
      kontakPendamping: survey.kontakPendamping,
      foto: survey.foto,
    };
    let saved: FieldSurvey | undefined;
    try {
      // An unchanged completeness selection must preserve PERLU_REVISI and MENUNGGU_VERIFIKASI.
      const response = exists
        ? await surveyApi.update(savedId, { ...input, ...(previous?.status !== survey.status && { status }) })
        : await surveyApi.create({
            ...input, status, surveyorId: survey.surveyorId ? Number(survey.surveyorId) : undefined,
          }, { idempotencyKey });
      saved = mapApiSurveyToSurvey(response.data);
      if (!exists) {
        savedSurveyIds.current.set(survey.id, saved.id);
        // A retry can replay the original draft POST after its response was lost.
        if (status === SurveyStatus.SELESAI_SURVEY && saved.workflowStatus === "DRAFT") {
          const submitted = await surveyApi.update(saved.id, { ...input, status });
          saved = mapApiSurveyToSurvey(submitted.data);
        }
      }
      if (status === SurveyStatus.SELESAI_SURVEY && !getSurveyWorkflow(saved).canVerify) {
        // A concurrent review can return the row to the operator during editing.
        throw new Error("survey belum masuk antrean verifikasi. Periksa status dan catatan admin sebelum mengajukan ulang.");
      }
      if (survey.associatedProgramId != null) {
        const links = await surveyApi.links(saved.id);
        const linked = links.data.some((link) =>
          typeof link === "object" && link !== null && "programId" in link &&
          Number(link.programId) === survey.associatedProgramId
        );
        if (!linked) {
          await surveyApi.link(saved.id, { programId: survey.associatedProgramId, relationType: "RELATED" });
        }
      }
      if (photoFile) await surveyApi.uploadPhoto(saved.id, photoFile);
      savedSurveyIds.current.delete(survey.id);
    } catch (error) {
      if (saved) {
        const reason = error instanceof Error ? error.message : "Asosiasi kegiatan atau unggahan foto gagal.";
        const message = "Survey tersimpan, tetapi " + reason;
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
        await refreshPrograms();
        showToast("Master kegiatan berhasil diperbarui.");
      } else {
        const kode = `PKP-${crypto.randomUUID()}`;
        const idempotencyKey = `activity-create-${kode}-${data.nama?.trim().toLowerCase()}`;
        await programApi.create({
          kode,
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
        }, { idempotencyKey });
        await refreshPrograms();
        showToast(data.operatorPengelolaId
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
      const response = await surveyApi.verify(survey.id);
      await syncSavedSurvey(mapApiSurveyToSurvey(response.data));
      showToast(`Survey ${survey.kodeSurvey} berhasil diverifikasi.`);
    } catch (error) {
      showToast(error instanceof ApiClientError ? error.message : "Verifikasi survey gagal.", "error");
    }
  };

  const handleRejectSurvey = async (survey: FieldSurvey, reason?: string) => {
    if (!reason || !reason.trim()) {
      showToast("Alasan penolakan wajib diisi.", "error");
      return;
    }
    try {
      const response = await surveyApi.review(survey.id, "DITOLAK", reason.trim());
      await syncSavedSurvey(mapApiSurveyToSurvey(response.data));
      showToast(`Survey ${survey.kodeSurvey} telah ditolak.`);
    } catch (error) {
      throw new Error(error instanceof ApiClientError ? error.message : "Penolakan survey gagal.");
    }
  };

  const handleRequestRevision = async (survey: FieldSurvey, reason?: string) => {
    if (!reason || !reason.trim()) {
      showToast("Alasan revisi wajib diisi.", "error");
      return;
    }
    try {
      const response = await surveyApi.review(survey.id, "PERLU_REVISI", reason.trim());
      await syncSavedSurvey(mapApiSurveyToSurvey(response.data));
      showToast(`Survey ${survey.kodeSurvey} diminta revisi.`);
    } catch (error) {
      throw new Error(error instanceof ApiClientError ? error.message : "Permintaan revisi gagal.");
    }
  };

  const handleCreateProgramFromSurvey = async (survey: FieldSurvey, customData?: Partial<Program>) => {
    const workflow = getSurveyWorkflow(survey);
    if (!workflow.isVerified || workflow.isConverted) {
      showToast("Survey harus sudah diverifikasi dan belum dikonversi sebelum dijadikan kegiatan.", "error");
      return false;
    }
    const newKode = `PKP-${crypto.randomUUID()}`;
    try {
      await surveyApi.convert(survey.id, {
        kode: newKode,
        nama: customData?.nama || survey.namaKegiatan,
        // Periode diisi operator; kode tetap stabil saat periode dikoreksi.
        periode: customData?.periode?.trim() ?? "",
        satuan: customData?.satuan || survey.satuan || "m2",
        target: customData?.target ?? survey.luasVolume ?? survey.panjang ?? 1,
        pagu: customData?.pagu ?? survey.estimasiBiaya ?? 0,
        operatorPengelolaId: customData?.operatorPengelolaId ? Number(customData.operatorPengelolaId) : null,
      });
      await Promise.all([refreshPrograms(), refreshSurveys()]);
      showToast(`Kegiatan baru dari survey "${survey.namaKegiatan}" berhasil dibuat di Master Kegiatan!`);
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

  const handleSaveProgress = async (progressData: {
    tanggal: string;
    status: "Belum Dikerjakan" | "Sedang Dikerjakan";
    tahap: string;
    realisasi: number;
    catatan: string;
    hasPhoto: boolean;
    fotoUrls?: string[];
    photoFiles?: File[];
  }) => {
    // Kunci foto yang sudah masuk object storage; dibuang jika pengajuan gagal.
    const allStorageKeys: string[] = [];
    const allOriginalNames: string[] = [];
    const discardUploadedDrafts = async () => {
      if (allStorageKeys.length === 0) return;
      await apiClient
        .post<ApiResponse<unknown>>(`/programs/${selectedProgramId}/progress`, { action: "discard", storageKeys: allStorageKeys })
        .catch(() => undefined);
    };
    try {
      const program = programs.find((p) => p.id === selectedProgramId);
      if (!program) {
        showToast("Program tidak ditemukan.", "error");
        return false;
      }
      if (progressData.photoFiles && progressData.photoFiles.length > 0) {
        for (const photoFile of progressData.photoFiles) {
          const presigned = await apiClient.post<ApiResponse<{
            uploadUrl: string;
            storageKey: string;
            expiresAt: string;
            expiresInSeconds: number;
            contentType: string;
          }>>(
            `/programs/${selectedProgramId}/progress`,
            { action: "presign", originalName: photoFile.name, mimeType: photoFile.type, fileSize: photoFile.size },
          );
          const { uploadUrl, storageKey } = presigned.data;
          allStorageKeys.push(storageKey);
          allOriginalNames.push(photoFile.name);
          try {
            const putResponse = await fetch(uploadUrl, {
              method: "PUT",
              body: photoFile,
              headers: { "Content-Type": photoFile.type },
            });
            if (!putResponse.ok) {
              const text = await putResponse.text().catch(() => "");
              throw new Error(`Object storage PUT gagal (${putResponse.status}): ${text}`);
            }
          } catch (err) {
            await discardUploadedDrafts();
            showToast(`Gagal mengupload foto progres: ${err instanceof Error ? err.message : String(err)}`, "error");
            return false;
          }
          await apiClient.post<ApiResponse<unknown>>(
            `/programs/${selectedProgramId}/progress`,
            { action: "complete", storageKey, originalName: photoFile.name, mimeType: photoFile.type, fileSize: photoFile.size },
          );
        }
        showToast(`${progressData.photoFiles.length} foto progres berhasil diupload ke object storage.`);
      }
      await programApi.addProgress(selectedProgramId, {
        tanggal: progressData.tanggal,
        tahap: progressData.tahap,
        nilai: progressData.realisasi,
        satuan: program.satuan || "Unit",
        keterangan: progressData.catatan,
        foto: progressData.hasPhoto,
        storageKey: allStorageKeys.length > 0 ? allStorageKeys.join(",") : null,
        originalName: allOriginalNames.length > 0 ? allOriginalNames.join(",") : null,
        status: progressData.status === "Sedang Dikerjakan" ? "SEDANG_DIKERJAKAN" : "BELUM_DIKERJAKAN",
      });
      await refreshPrograms();
      showToast("Realisasi berhasil disimpan dan ringkasan diperbarui.");
      return true;
    } catch (error) {
      await discardUploadedDrafts();
      showToast(error instanceof ApiClientError ? error.message : "Realisasi gagal disimpan.", "error");
      return false;
    }
  };

  const handleMarkComplete = async (program: Program, hasPhoto: boolean) => {
    try {
      await programApi.complete(program.id, { foto: hasPhoto });
      await refreshPrograms();
      showToast("Kegiatan ditandai selesai dan status telah dikunci.");
    } catch (error) {
      showToast(error instanceof ApiClientError ? error.message : "Kegiatan gagal diselesaikan.", "error");
    }
  };

  const handleVerifyCost = useCallback(async (costId: number, decision: "APPROVED" | "REJECTED", rejectionReason?: string) => {
    await programApi.verifyCost(costId, { decision, rejectionReason });
    await refreshPrograms();
  }, [refreshPrograms]);

  const handleSaveCost = async (costData: { tanggal: string; tahap: string; uraian: string; nominal: number; hasProof: boolean }) => {
    if (!targetProgramForCost) return;
    try {
      await programApi.addCost(targetProgramForCost.id, {
        tanggal: costData.tanggal,
        uraian: `${costData.tahap}: ${costData.uraian}`,
        nominal: costData.nominal,
        bukti: costData.hasProof,
      });
      await refreshPrograms();
      showToast("Penggunaan biaya berhasil dicatat. Sisa anggaran diperbarui.");
      setCostModalOpen(false);
      setTargetProgramForCost(null);
    } catch (error) {
      showToast(error instanceof ApiClientError ? error.message : "Penggunaan biaya gagal dicatat.", "error");
    }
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
