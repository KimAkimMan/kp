import { apiClient, type ApiResponse, type PaginatedResponse, type RequestOptions } from "@/lib/api/client";
import type { ApiSurvey, ConvertSurveyInput, SurveyFilters, SurveyInput, SurveyReviewsResponse } from "@/lib/api/types";

// An interrupted metadata request can safely reuse a PUT that already finished.
const pendingPhotoUploads = new WeakMap<File, { surveyId: string; storageKey: string }>();

/**
 * Klien API untuk domain survey lapangan.
 * Semua method melempar `ApiClientError` jika backend mengembalikan status non-2xx.
 */
export const surveyApi = {
  /**
   * Ambil daftar survey dengan paginasi dan filter.
   * @param filters - Filter dan paginasi (page, pageSize, status, search, kecamatan)
   * @returns Promise berisi `data` (array survey) dan `meta` paginasi
   * @throws {ApiClientError} 400 jika parameter paginasi tidak valid, 403 jika tidak berhak
   */
  list(filters?: SurveyFilters) {
    const { page, pageSize, ...rest } = filters ?? {};
    return apiClient.get<PaginatedResponse<ApiSurvey>>("/surveys", {
      page,
      pageSize,
      ...rest,
    });
  },

  /**
   * Ambil detail satu survey berdasarkan ID.
   * @param id - ID survey
   * @returns Promise berisi `data.survey`
   * @throws {ApiClientError} 404 jika survey tidak ditemukan, 403 jika tidak berhak
   */
  get(id: string) {
    return apiClient.get<ApiResponse<ApiSurvey>>(`/surveys/${encodeURIComponent(id)}`);
  },

  /**
   * Buat survey baru.
   * @param input - Data survey baru
   * @returns Promise berisi `data.survey` yang dibuat
   * @throws {ApiClientError} 400 jika input tidak valid, 403 jika tidak berhak
   */
  create(input: SurveyInput, options?: RequestOptions) {
    // Kunci idempotensi dikirim oleh pemanggil agar respons yang hilang karena
    // gangguan jaringan dapat direplay oleh server tanpa membuat survey duplikat.
    return apiClient.post<ApiResponse<ApiSurvey>>("/surveys", input, options);
  },

  /**
   * Perbarui data survey berdasarkan ID.
   * @param id - ID survey
   * @param input - Field yang ingin diperbarui
   * @returns Promise berisi `data.survey` yang diperbarui
   * @throws {ApiClientError} 400 jika input tidak valid, 404 jika tidak ditemukan, 403 jika tidak berhak
   */
  update(id: string, input: Partial<SurveyInput>) {
    return apiClient.patch<ApiResponse<ApiSurvey>>(`/surveys/${encodeURIComponent(id)}`, input);
  },

  /**
   * Hapus survey berdasarkan ID.
   * @param id - ID survey
   * @returns Promise berisi `data` survey yang dihapus
   * @throws {ApiClientError} 404 jika tidak ditemukan, 403 jika tidak berhak
   */
  remove(id: string) {
    return apiClient.delete<ApiResponse<ApiSurvey>>(`/surveys/${encodeURIComponent(id)}`);
  },

  /**
   * Verifikasi survey.
   * @param id - ID survey
   * @returns Promise berisi `data.survey` yang diverifikasi
   * @throws {ApiClientError} 400 jika input tidak valid, 403 jika tidak berhak
   */
  verify(id: string, expectedUpdatedAt: string) {
    return apiClient.post<ApiResponse<ApiSurvey>>(
      `/surveys/${encodeURIComponent(id)}/verify`,
      { expectedUpdatedAt },
    );
  },

  /**
   * Konversi survey menjadi program.
   * @param id - ID survey
   * @param input - Data konversi (kode, nama, pj, periode, satuan, target, pagu)
   * @returns Promise berisi `data` hasil konversi
   * @throws {ApiClientError} 400 jika input tidak valid, 403 jika tidak berhak
   */
  convert(id: string, input: ConvertSurveyInput) {
    return apiClient.post<ApiResponse<unknown>>(
      `/surveys/${encodeURIComponent(id)}/convert`,
      input,
    );
  },

  /**
   * Ambil daftar foto survey.
   * @param id - ID survey
   * @returns Promise berisi array foto
   */
  photos(id: string) { return apiClient.get<ApiResponse<unknown[]>>(`/surveys/${encodeURIComponent(id)}/photos`); },

  /**
   * Upload foto survey.
   * @param id - ID survey
   * @param file - File foto
   * @param input - Metadata opsional (caption, latitude, longitude)
   * @returns Promise berisi `data` foto yang diupload
   */
  async uploadPhoto(id: string, file: File, input?: { caption?: string; latitude?: number; longitude?: number }) {
    try {
      const metadata = { originalName: file.name, mimeType: file.type, fileSize: file.size };
      const path = `/surveys/${encodeURIComponent(id)}/photos`;
      let uploaded = pendingPhotoUploads.get(file);
      if (uploaded?.surveyId !== id) {
        const { data } = await apiClient.post<ApiResponse<{ uploadUrl: string; storageKey: string }>>(
          `${path}/presign`, metadata,
        );
        const response = await fetch(data.uploadUrl, {
          method: "PUT", body: file, headers: { "Content-Type": file.type },
        });
        if (!response.ok) throw new Error(`Unggah ke penyimpanan gagal (${response.status}).`);
        uploaded = { surveyId: id, storageKey: data.storageKey };
        pendingPhotoUploads.set(file, uploaded);
      }
      const result = await apiClient.post<ApiResponse<unknown>>(`${path}/complete`, {
        ...metadata, storageKey: uploaded.storageKey,
        caption: input?.caption ?? null, latitude: input?.latitude ?? null, longitude: input?.longitude ?? null,
      });
      pendingPhotoUploads.delete(file);
      return result;
    } catch (err) {
      if (err instanceof Error) {
        throw new Error(`Upload foto gagal: ${err.message}`);
      }
      throw new Error("Upload foto gagal: kesalahan tidak diketahui");
    }
  },

  /**
   * Hapus foto survey.
   * @param photoId - ID foto
   * @returns Promise berisi `data` foto yang dihapus
   */
  removePhoto(photoId: string) { return apiClient.delete<ApiResponse<unknown>>(`/surveys/photos/${encodeURIComponent(photoId)}`); },

  /**
   * Ambil daftar review survey.
   * @param id - ID survey
   * @returns Promise berisi array review
   */
  reviews(id: string) {
    return apiClient.request<ApiResponse<SurveyReviewsResponse>>(
      `/surveys/${encodeURIComponent(id)}/reviews`,
      { method: "GET", cache: "no-store" },
    );
  },

  /**
   * Berikan keputusan review (tolak/revisi/setuju) pada survey.
   * @param id - ID survey
   * @param decision - "DITOLAK" | "PERLU_REVISI" | "DISETUJUI"
   * @param notes - Catatan alasan keputusan
   */
  review(id: string, decision: "DITOLAK" | "PERLU_REVISI" | "DISETUJUI", expectedUpdatedAt: string, notes?: string) {
    return apiClient.post<ApiResponse<ApiSurvey>>(`/surveys/${encodeURIComponent(id)}/reviews`, { decision, notes, expectedUpdatedAt });
  },

  /**
   * Ambil riwayat status survey.
   * @param id - ID survey
   * @returns Promise berisi array riwayat status
   */
  statusHistory(id: string) { return apiClient.get<ApiResponse<unknown[]>>(`/surveys/${encodeURIComponent(id)}/status-history`); },

  /**
   * Ambil daftar link survey-program.
   * @param id - ID survey
   * @returns Promise berisi array link
   */
  links(id: string) { return apiClient.get<ApiResponse<unknown[]>>(`/surveys/${encodeURIComponent(id)}/links`); },

  /**
   * Buat link survey ke program.
   * @param id - ID survey
   * @param input - Data link (programId, relationType)
   * @returns Promise berisi `data` link yang dibuat
   */
  link(id: string, input: { programId: number; relationType?: string }) { return apiClient.post<ApiResponse<unknown>>(`/surveys/${encodeURIComponent(id)}/links`, input); },

  /**
   * Hapus link survey-program.
   * @param linkId - ID link
   * @returns Promise berisi `data` link yang dihapus
   */
  removeLink(linkId: string) { return apiClient.delete<ApiResponse<unknown>>(`/surveys/links/${encodeURIComponent(linkId)}`); },

  /** Ambil URL unduhan foto survey (presigned download URL). */
  photoDownload(photoId: string) {
    return apiClient.get<ApiResponse<{
      photo: { id: string; storageKey: string; originalName: string | null; surveyId: string; createdAt: string };
      downloadUrl: string;
      expiresAt: string;
      expiresInSeconds: number;
    }>>(`/surveys/photos/${encodeURIComponent(photoId)}/download`);
  },
};
