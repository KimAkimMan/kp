import { apiClient, type ApiResponse, type PaginatedResponse } from "@/lib/api/client";
import type {
  ApiProgram,
  CreateCostInput,
  CreateProgressInput,
  ProgramFilters,
  ConvertSurveyInput,
  CreateProgramInput,
  UpdateProgramInput,
  PublicProgram,
  PublicProgramFilters,
  PublicProgramSummary,
  PublicAchievement,
} from "@/lib/api/types";
import type { PublicPhotoDto as DocumentationPhoto } from "./program-public.service";

// Pertahankan bukti untuk pengiriman ulang selama file masih dipakai formulir.
const costUploads = new WeakMap<File, { programId: number; operationId: string; storageKey: string }>();

/**
 * Klien API untuk domain program dan kegiatan.
 * Semua method melempar `ApiClientError` jika backend mengembalikan status non-2xx.
 */
export const programApi = {
  /** Mengambil daftar program beserta metadata pagination. */
  list(filters?: ProgramFilters) {
    return apiClient.get<PaginatedResponse<ApiProgram>>("/programs", filters);
  },
  /** Mengambil detail satu program berdasarkan ID. */
  get(id: number) {
    return apiClient.get<ApiResponse<ApiProgram>>(`/programs/${id}`);
  },
  /** Membuat program baru. */
  create(input: CreateProgramInput, options?: { idempotencyKey?: string }) {
    return apiClient.post<ApiResponse<{ program: ApiProgram; created: boolean }>>("/programs", input, options);
  },
  /** Membuat program baru atau memperbarui yang sudah ada berdasarkan `kode`. */
  upsert(
    input: CreateProgramInput,
    options?: { idempotencyKey?: string },
  ) {
    return apiClient.put<ApiResponse<ApiProgram>>(
      "/programs",
      input,
      options,
    );
  },
  /** Memperbarui data atau status program berdasarkan ID. */
  update(id: number, input: UpdateProgramInput) {
    return apiClient.patch<ApiResponse<ApiProgram>>(`/programs/${id}`, input);
  },
  /** Menghapus atau menonaktifkan program berdasarkan ID. */
  remove(id: number) {
    return apiClient.delete<ApiResponse<ApiProgram>>(`/programs/${id}`);
  },
  /** Mengambil daftar program publik beserta metadata pagination. */
  public(filters?: PublicProgramFilters) {
    return apiClient.request<PaginatedResponse<PublicProgram>>("/public/programs", {
      method: "GET",
      query: filters,
      cache: "no-store",
    });
  },
  /** Ringkasan statistik dan opsi filter publik. */
  publicSummary(filters?: Pick<PublicProgramFilters, "tahun" | "kategori">) {
    return apiClient.request<{ data: PublicProgramSummary }>("/public/summary", {
      method: "GET",
      query: filters,
      cache: "no-store",
    });
  },
  /** Baris capaian publik minimal untuk grafik kinerja. */
  publicAchievements() {
    return apiClient.request<{ data: PublicAchievement[] }>(
      "/public/achievements",
      { method: "GET", cache: "no-store" },
    );
  },
  /** Mengambil daftar foto dokumentasi publik. */
  documentation() {
    return apiClient.request<{ data: DocumentationPhoto[] }>(
      "/public/documentation",
      { method: "GET", cache: "no-store" },
    );
  },
  /** Mengklaim program untuk operator yang sedang login. */
  claim(id: number) {
    return apiClient.post<ApiResponse<ApiProgram>>(`/programs/${id}/claim`);
  },
  async uploadProgressPhotos(id: number, files: File[]) {
    const storageKeys: string[] = [];
    const path = `/programs/${id}/progress`;
    try {
      for (const file of files) {
        const metadata = { originalName: file.name, mimeType: file.type, fileSize: file.size };
        const { data } = await apiClient.post<ApiResponse<{ uploadUrl: string; storageKey: string }>>(
          path, { action: "presign", ...metadata },
        );
        const uploaded = await fetch(data.uploadUrl, {
          method: "PUT", body: file, headers: { "Content-Type": file.type },
        });
        if (!uploaded.ok) throw new Error(`Unggah foto gagal (HTTP ${uploaded.status}).`);
        storageKeys.push(data.storageKey);
        await apiClient.post(path, { action: "complete", storageKey: data.storageKey, ...metadata });
      }
    } catch (error) {
      await programApi.discardProgressPhotos(id, storageKeys);
      throw error;
    }
    return { storageKey: storageKeys.join(","), originalName: files.map((file) => file.name).join(",") };
  },
  async discardProgressPhotos(id: number, storageKeys: string[]) {
    if (!storageKeys.length) return;
    await apiClient.post(`/programs/${id}/progress`, { action: "discard", storageKeys }).catch(() => undefined);
  },
  async addProgress(
    id: number,
    input: CreateProgressInput,
    photoFiles?: File[],
    options?: { idempotencyKey: string },
  ) {
    const body = photoFiles?.length ? { ...input, ...await programApi.uploadProgressPhotos(id, photoFiles) } : input;
    const path = `/programs/${id}/progress`;
    type Response = ApiResponse<{ program: ApiProgram }>;
    return options ? apiClient.post<Response>(path, body, options) : apiClient.post<Response>(path, body);
  },
  /** Menambahkan biaya pada program. */
  async addCost(id: number, input: CreateCostInput, options?: { idempotencyKey: string; proof?: File }) {
    const path = "/programs/" + id + "/costs";
    const file = options?.proof;
    let document;
    if (file && options) {
      const metadata = { originalName: file.name, mimeType: file.type, fileSize: file.size };
      const previous = costUploads.get(file);
      let storageKey = previous?.programId === id && previous.operationId === options.idempotencyKey
        ? previous.storageKey : undefined;
      if (!storageKey) {
        const { data } = await apiClient.post<ApiResponse<{ uploadUrl: string; storageKey: string }>>(
          path, { action: "presign", ...metadata },
        );
        const uploaded = await fetch(data.uploadUrl, { method: "PUT", body: file, headers: { "Content-Type": file.type } });
        if (!uploaded.ok) throw new Error("Bukti biaya gagal diunggah. Silakan coba lagi.");
        storageKey = data.storageKey;
        costUploads.set(file, { programId: id, operationId: options.idempotencyKey, storageKey });
      }
      document = { ...metadata, storageKey };
    }
    return apiClient.post<ApiResponse<unknown>>(path, { ...input, document }, { idempotencyKey: options?.idempotencyKey });
  },
  costDocumentDownload(costId: number, documentId: string) {
    return apiClient.get<ApiResponse<{ downloadUrl: string }>>(
      "/costs/" + costId + "/documents/" + encodeURIComponent(documentId) + "/download",
    );
  },
  /** Menyelesaikan program dengan opsi bukti foto. */
  complete(id: number, input?: { foto?: boolean; storageKey?: string }, options?: { idempotencyKey: string }) {
    return apiClient.post<ApiResponse<ApiProgram>>(`/programs/${id}/complete`, input, options);
  },
  /** Mengambil riwayat perubahan program. */
  history(id: number) { return apiClient.get<ApiResponse<unknown[]>>(`/programs/${id}/history`); },
  /** Mengambil daftar progres program. */
  progress(id: number) { return apiClient.get<ApiResponse<unknown[]>>(`/programs/${id}/progress`); },
  /** Ambil URL presigned foto dokumentasi pada satu baris riwayat progres. */
  historyPhoto(historyId: number) {
    return apiClient.get<ApiResponse<{
      history: { id: number; programId: number; storageKey: string | null; originalName: string | null };
      downloads: Array<{
        storageKey: string;
        originalName: string;
        mimeType: string;
        downloadUrl: string;
        attachmentUrl: string;
        expiresAt: string;
        expiresInSeconds: number;
      }>;
    }>>(
      `/programs/history/photos/${encodeURIComponent(String(historyId))}/download`,
    );
  },
  /** Ambil URL unduhan foto progres (presigned download URL). */
  progressPhoto(progressId: number) {
    return apiClient.get<ApiResponse<{ photo: { id: number; storageKey: string; originalName: string | null; tahap: string; tanggal: string }; downloadUrl: string; expiresAt: string; expiresInSeconds: number }>>(
      `/programs/progress/photos/${encodeURIComponent(String(progressId))}/download`,
    );
  },
  /** Mengambil daftar biaya program. */
  costs(id: number) { return apiClient.get<ApiResponse<unknown[]>>(`/programs/${id}/costs`); },
  /** Mengambil penugasan operator untuk program. */
  assignments(id: number) { return apiClient.get<ApiResponse<unknown[]>>(`/programs/${id}/assignments`); },
  /** Menugaskan operator pada program beserta catatan penugasan. */
  assign(id: number, input: { operatorId: number; notes?: string }) { return apiClient.post<ApiResponse<unknown>>(`/programs/${id}/assignments`, input); },
  /** Menerima penugasan operator pada program. */
  acceptAssignment(programId: number, assignmentId: number) { return apiClient.post<ApiResponse<unknown>>(`/programs/${programId}/assignments/${assignmentId}`); },
  /** Membebaskan penugasan operator dari program. */
  releaseAssignment(programId: number, assignmentId: number) { return apiClient.patch<ApiResponse<unknown>>(`/programs/${programId}/assignments/${assignmentId}`, { action: "release" }); },
  /** Menghapus penugasan operator dari program. */
  removeAssignment(programId: number, assignmentId: number) { return apiClient.delete<ApiResponse<unknown>>(`/programs/${programId}/assignments/${assignmentId}`); },
  /** Memverifikasi atau menolak laporan progres. */
  /** Memverifikasi atau menolak laporan biaya. */
  verifyCost(id: number, input: { decision: "APPROVED" | "REJECTED"; rejectionReason?: string }) { return apiClient.patch<ApiResponse<unknown>>(`/costs/${id}`, input); },
  /** Mengambil daftar dokumen bukti biaya. */
  costDocuments(costId: number) { return apiClient.get<ApiResponse<unknown[]>>(`/costs/${costId}`); },
  /** Mengunggah dokumen bukti biaya ke object storage langsung (bypass server). */
  async uploadCostDocument(costId: number, file: File) {
    // 1. Minta presigned upload URL dari server
    const presigned = await apiClient.post<ApiResponse<{
      uploadUrl: string;
      storageKey: string;
      expiresAt: string;
      expiresInSeconds: number;
      contentType: string;
    }>>(
      `/costs/${costId}/documents/presign`,
      { originalName: file.name, mimeType: file.type, fileSize: file.size },
    );
    const { uploadUrl, storageKey } = presigned.data;

    // 2. Upload file langsung ke object storage (bypass server)
    await fetch(uploadUrl, {
      method: "PUT",
      body: file,
      headers: { "Content-Type": file.type },
    });

    // 3. Beri tahu server bahwa upload selesai
    return apiClient.post<ApiResponse<unknown>>(
      `/costs/${costId}/documents/complete`,
      { storageKey, originalName: file.name, mimeType: file.type, fileSize: file.size },
    );
  },
  /** Menghapus dokumen bukti biaya berdasarkan ID dokumen. */
  removeCostDocument(costId: number, documentId: string) { return apiClient.delete<ApiResponse<unknown>>(`/costs/${costId}/documents/${encodeURIComponent(documentId)}`); },
};

export type { ConvertSurveyInput, DocumentationPhoto };
