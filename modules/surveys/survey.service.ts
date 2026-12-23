import { lockEligibleOperator } from "../programs/program-mutation.guard";
import { surveyInclude, surveyRepository, withSurveyEvidence } from "./survey.repository";
import { ApiError } from "@/lib/http/api-error";
import { randomUUID } from "node:crypto";
import type { SurveyInput } from "./survey.types";
import { prisma } from "@/lib/prisma";
import type { AuthenticatedUser } from "@/modules/auth/auth.types";
import { fromDbLabel, SURVEY_CONDITION_LABEL, SURVEY_STATUS_FROM_DB } from "@/lib/db-status";
import { surveyReviewRepository } from "./survey-review.repository";
import { canReviewSurvey, isConvertedSurvey, nextSurveyVersion } from "./survey-workflow";
import { canonicalUnit, normalizeProgramMutation } from "../programs/program-mutation.guard";
import { missingMeasurements, surveyMeasurements } from "./survey-volume";

function generateKodeSurvey(): string {
  const now = new Date();
  const datePart = now.toISOString().slice(0, 10).replace(/-/g, "");
  const randomPart = randomUUID().slice(0, 8).toUpperCase();
  return `SRV-${datePart}-${randomPart}`;
}

export const surveyService = {
  list(filters?: { search?: string; status?: SurveyInput["status"]; kecamatan?: string; pagination?: { skip: number; pageSize: number } }, user?: AuthenticatedUser) {
    return surveyRepository.findMany({
      ...filters,
      surveyorId: user?.role === "OPERATOR" ? user.id : undefined,
    });
  },

  async get(id: string, user?: AuthenticatedUser) {
    const survey = await surveyRepository.findById(id);
    if (!survey) throw new ApiError("SURVEY_NOT_FOUND", "Survey tidak ditemukan.", 404);
    if (user?.role === "OPERATOR" && survey.surveyorId !== user.id) {
      throw new ApiError("FORBIDDEN", "Anda tidak dapat melihat survey operator lain.", 403);
    }
    return survey;
  },

  create(input: SurveyInput, user?: AuthenticatedUser) {
    if (input.programId != null) {
      throw new ApiError("SURVEY_PROGRAM_RESERVED", "programId hanya untuk konversi formal. Gunakan link survey-kegiatan untuk asosiasi biasa.", 400);
    }
    if (["DIVERIFIKASI", "DIKONVERSI", "PERLU_REVISI"].includes(input.status)) {
      throw new ApiError("SURVEY_ACTION_REQUIRED", "Gunakan aksi review atau konversi untuk mengubah status keputusan survey.", 400);
    }
    // Auto-generate kodeSurvey if not provided
    const kodeSurvey = input.kodeSurvey?.trim() || generateKodeSurvey();

    const status = input.status ?? "MENUNGGU_VERIFIKASI";
    const measurements = surveyMeasurements(input);
    if (canReviewSurvey(status) && measurements.luasVolume == null) {
      throw new ApiError("VALIDATION_ERROR", missingMeasurements, 400);
    }
    const surveyInput: SurveyInput = {
      ...input,
      kodeSurvey,
      status,
      ...(canReviewSurvey(status) && measurements),
    };

    if (user?.role === "OPERATOR" && surveyInput.status === "DIVERIFIKASI") {
      throw new ApiError("FORBIDDEN", "Operator tidak dapat memverifikasi survey.", 403);
    }
    return surveyRepository.create(surveyInput, surveyInput.id ?? randomUUID());
  },

  async update(id: string, input: Partial<SurveyInput>, user?: AuthenticatedUser) {
    if (input.programId !== undefined || (input.status !== undefined && ["DIVERIFIKASI", "DIKONVERSI", "PERLU_REVISI"].includes(input.status))) {
      throw new ApiError("SURVEY_ACTION_REQUIRED", "Gunakan aksi review, konversi, atau link survey-kegiatan; relasi lama tidak dapat ditimpa melalui edit survey.", 400);
    }
    const survey = await this.get(id, user);
    if (user?.role === "OPERATOR" && survey.surveyorId !== user.id) {
      throw new ApiError("FORBIDDEN", "Anda tidak dapat mengubah survey operator lain.", 403);
    }
    if (
      user?.role === "OPERATOR" &&
      (input.surveyorId !== undefined || input.programId !== undefined || input.status === "DIVERIFIKASI" || input.status === "DIKONVERSI")
    ) {
      throw new ApiError("FORBIDDEN", "Operator tidak dapat mengubah kepemilikan, program, atau status verifikasi survey.", 403);
    }
    if (survey.status === "DIVERIFIKASI" || survey.status === "DIKONVERSI") {
      throw new ApiError("SURVEY_LOCKED", "Survey yang telah diverifikasi tidak dapat diubah.", 409);
    }
    return prisma.$transaction(async (tx) => {
      // Lock survey row untuk mencegah race condition pada perubahan status.
      const locked = await tx.$queryRawUnsafe<Array<{ id: string; status: string; surveyorId: number | null; deletedAt: unknown }>>(
        `SELECT id, status, surveyorId, deletedAt FROM FieldSurvey WHERE id = ? FOR UPDATE`,
        id,
      );
      if (!locked || locked.length === 0) throw new ApiError("SURVEY_NOT_FOUND", "Survey tidak ditemukan.", 404);
      if (locked[0].deletedAt !== null) throw new ApiError("SURVEY_NOT_FOUND", "Survey tidak ditemukan.", 404);
      const lockedStatus = fromDbLabel(SURVEY_STATUS_FROM_DB, locked[0].status) as SurveyInput["status"];
      if (user?.role === "OPERATOR" && locked[0].surveyorId !== user.id) {
        throw new ApiError("FORBIDDEN", "Kepemilikan survey telah berubah. Muat ulang data.", 403);
      }
      if (lockedStatus === "DIVERIFIKASI" || lockedStatus === "DIKONVERSI") {
        throw new ApiError("SURVEY_LOCKED", "Survey yang telah diverifikasi tidak dapat diubah.", 409);
      }
      const current = await tx.fieldSurvey.findFirst({
        where: { id, deletedAt: null }, include: { _count: { select: { photos: true } } },
      });
      if (!current) throw new ApiError("SURVEY_NOT_FOUND", "Survey tidak ditemukan.", 404);
      const submitting = canReviewSurvey(input.status) && !canReviewSurvey(lockedStatus);
      const submitted = canReviewSurvey(input.status ?? lockedStatus);
      const unitChanged = input.satuan !== undefined && canonicalUnit(input.satuan ?? "") !== canonicalUnit(current.satuan ?? "");
      const measurements = surveyMeasurements({ ...current, ...(unitChanged && { luasVolume: null }), ...input });
      if (submitted && measurements.luasVolume == null) {
        throw new ApiError("VALIDATION_ERROR", missingMeasurements, 400);
      }
      const fotoUrl = input.fotoUrl === undefined ? current.fotoUrl : input.fotoUrl;
      const updated = await tx.fieldSurvey.update({
        where: { id },
        data: {
          ...input,
          ...((submitted || unitChanged) && { ...measurements, satuan: measurements.satuan || null }),
          foto: Boolean(fotoUrl || current._count?.photos),
          updatedAt: nextSurveyVersion(current.updatedAt),
          ...(input.tanggal === undefined ? {} : { tanggal: new Date(input.tanggal) }),
          ...(submitting && { submittedAt: new Date() }),
        },
        include: surveyInclude,
      });
      if (input.status !== undefined && input.status !== lockedStatus) {
        await tx.surveyStatusHistory.create({
          data: {
            surveyId: id,
            fromStatus: lockedStatus,
            toStatus: input.status,
            changedById: user?.id ?? null,
            reason: submitting && lockedStatus === "PERLU_REVISI" ? "Pengajuan ulang setelah revisi" : undefined,
          },
        });
      }
      return withSurveyEvidence(updated);
    });
  },

  async remove(id: string) {
    await this.get(id);
    return surveyRepository.delete(id);
  },

  async verify(id: string, reviewerId: number, expectedUpdatedAt: Date) {
    // Both public actions use the same conditional transition and audit trail.
    return surveyReviewRepository.review(id, "DISETUJUI", undefined, reviewerId, expectedUpdatedAt);
  },

  async convertToProgram(id: string, input: {
    kode: string;
    nama?: string;
    periode?: string;
    satuan: string;
    target: number;
    pagu?: number;
    operatorPengelolaId?: number | null;
  }, createdById?: number) {
    return prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRawUnsafe<Array<{
        id: string;
        status: string;
        programId: number | null;
      }>>(
        `SELECT id, status, programId FROM FieldSurvey WHERE id = ? FOR UPDATE`,
        id,
      );
      if (!locked || locked.length === 0) {
        throw new ApiError("SURVEY_NOT_FOUND", "Survey tidak ditemukan.", 404);
      }
      const survey = await tx.fieldSurvey.findFirst({ where: { id, deletedAt: null } });
      if (!survey) throw new ApiError("SURVEY_NOT_FOUND", "Survey tidak ditemukan.", 404);
      if (isConvertedSurvey(fromDbLabel(SURVEY_STATUS_FROM_DB, locked[0].status)) || isConvertedSurvey(survey.status)) {
        throw new ApiError("SURVEY_ALREADY_CONVERTED", "Survey pernah dikonversi. Penghapusan kegiatan tidak membuka konversi ulang; pulihkan kegiatan melalui Admin.", 409);
      }
      if (locked[0].programId || survey.programId) {
        throw new ApiError("SURVEY_LEGACY_PROGRAM_LINK", "Survey memiliki relasi kegiatan lama. Relasi dipertahankan; tinjau riwayat dan pisahkan asosiasi melalui link sebelum konversi formal.", 409);
      }
      if (fromDbLabel(SURVEY_STATUS_FROM_DB, locked[0].status) !== "DIVERIFIKASI" || survey.status !== "DIVERIFIKASI") {
        throw new ApiError("SURVEY_NOT_VERIFIED", "Survey harus diverifikasi sebelum dikonversi.", 409);
      }
      if (!survey.satuan?.trim() || canonicalUnit(input.satuan) !== canonicalUnit(survey.satuan)) {
        throw new ApiError("VALIDATION_ERROR", "Satuan kegiatan harus mengikuti survey terverifikasi.", 400);
      }
      const measurements = surveyMeasurements(survey);
      if (measurements.luasVolume == null || measurements.luasVolume !== input.target) {
        throw new ApiError("VALIDATION_ERROR", "Target harus mengikuti volume survey terverifikasi.", 400);
      }
      // Conversion is another creation path: apply the same baseline/dimension
      // invariant before persisting an immutable baseline from the locked source.
      const targetData = normalizeProgramMutation({
        kode: input.kode,
        nama: input.nama ?? survey.namaKegiatan,
        kategori: survey.kategori,
        lokasi: [survey.detailLokasi, survey.desaKelurahan, survey.kecamatan].filter(Boolean).join(", "),
        periode: input.periode?.trim() ?? "",
        satuan: measurements.satuan,
        target: input.target,
        targetAwal: input.target,
        panjang: measurements.panjang,
        lebarJalan: measurements.lebar,
        tinggi: measurements.tinggi,
      });

      // Legacy API omission keeps the surveyor default. Explicit null is unassigned.
      // The Admin UI always sends a confirmed ID or null, never omission.
      const targetOperatorId = input.operatorPengelolaId === undefined ? survey.surveyorId : input.operatorPengelolaId;
      const targetOperator = targetOperatorId !== null
        ? await tx.user.findFirst({
            where: { id: targetOperatorId, role: "OPERATOR", isActive: true, deletedAt: null },
            select: { nama: true },
          })
        : null;
      if (targetOperatorId !== null && !targetOperator) {
        throw new ApiError("OPERATOR_NOT_FOUND", "Operator tidak ditemukan atau tidak aktif.", 404);
      }
      if (targetOperatorId !== null) await lockEligibleOperator(tx, targetOperatorId);
      const targetOperatorName = targetOperator?.nama ?? null;

      // Pagu default dari estimasiBiaya survey, bisa di-override oleh input.pagu.
      const paguValue = input.pagu ?? survey.estimasiBiaya ?? 0;

      const program = await tx.program.create({
        data: {
          kode: input.kode,
          nama: input.nama ?? survey.namaKegiatan,
          namaKegiatan: input.nama ?? survey.namaKegiatan,
          kategori: survey.kategori,
          lokasi: [survey.detailLokasi, survey.desaKelurahan, survey.kecamatan].filter(Boolean).join(", "),
          kecamatan: survey.kecamatan,
          desaKelurahan: survey.desaKelurahan,
          detailLokasi: survey.detailLokasi,
          createdById,
          operatorPengelola: targetOperatorName,
          operatorPengelolaId: targetOperatorId,
          periode: input.periode?.trim() ?? "",
          satuan: targetData.satuan,
          targetAwal: targetData.targetAwal,
          target: targetData.target,
          targetVolume: targetData.target,
          realisasi: 0,
          realisasiVolume: 0,
          status: "BELUM_DIKERJAKAN",
          update: new Date().toISOString(),
          sumber: `Hasil Survey Lapangan (${survey.kodeSurvey})`,
          catatan: `${survey.uraianTemuan} Rekomendasi: ${survey.rekomendasi}`,
          pagu: paguValue,
          penggunaan: 0,
          penggunaanBiaya: 0,
          panjang: targetData.panjang,
          lebarJalan: targetData.lebarJalan,
          tinggi: targetData.tinggi,
          kondisiJalan: fromDbLabel(SURVEY_CONDITION_LABEL, survey.kondisi),
        },
      });
      await tx.fieldSurvey.update({
        where: { id },
        data: { programId: program.id, status: "DIKONVERSI" },
      });
      await tx.surveyStatusHistory.create({
        data: {
          surveyId: id,
          fromStatus: survey.status,
          toStatus: "DIKONVERSI",
          changedById: createdById ?? null,
          reason: "Konversi survey menjadi program",
        },
      });
      await tx.surveyProgramLink.create({
        data: {
          surveyId: id,
          programId: program.id,
          relationType: "CONVERTED_TO_PROGRAM",
        },
      });
      if (targetOperatorId !== null) {
        await tx.programAssignment.create({
          data: {
            programId: program.id,
            operatorId: targetOperatorId,
            assignedById: createdById,
            status: "DITERIMA",
            acceptedAt: new Date(),
          },
        });
      }
      return program;
    });
  },
};
