import type { CompletedUpload } from "@/modules/storage/direct-upload.service";
import { ApiError } from "@/lib/http/api-error";
import { prisma } from "@/lib/prisma";
import { ProgramStatus, ProgressStatus } from "@/generated/prisma/client";
import { sanitizeInputObject } from "./input-sanitizer";
import { fromDbLabel, PROGRAM_STATUS_FROM_DB } from "@/lib/db-status";
import { programActionSelect } from "./program-action.dto";
import { resolveProgressUploads } from "./progress-upload.guard";
import { assertLockedProgramEditor, assertLockedProgramManager, lockProgram } from "./program-mutation.guard";
import { canonicalUnit, cumulativeVolume, roundVolume } from "./program-volume";

export type CreateProgressInput = {
  tanggal: string;
  tahap: string;
  nilai: number;
  satuan: string;
  keterangan: string;
  foto?: boolean;
  storageKey?: string | null;
  originalName?: string | null;
  status: "BELUM_DIKERJAKAN" | "SEDANG_DIKERJAKAN" | "SELESAI_DIKERJAKAN";
};

export type CreateCostInput = {
  tanggal: string;
  uraian: string;
  nominal: number;
  bukti?: boolean;
};

function parseDate(value: string): Date {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new ApiError("VALIDATION_ERROR", "Tanggal tidak valid.", 400);
  }
  return date;
}

function photoMetadata(uploads: Awaited<ReturnType<typeof resolveProgressUploads>>) {
  if (!uploads.length) return { foto: false, storageKey: null, originalName: null };
  // Nama berkas dan key tersimpan berpasangan dalam dua daftar dipisahkan koma.
  const originalName = uploads.map((upload) => upload.originalName.replaceAll(",", "_")).join(",");
  if (originalName.length > 255) {
    throw new ApiError("INVALID_PROGRESS_UPLOAD", "Nama berkas terlalu panjang. Persingkat nama foto lalu unggah ulang.", 400);
  }
  return { foto: true, storageKey: uploads.map((upload) => upload.storageKey).join(","), originalName };
}

function assertStarted(start: Date | null, date: Date) {
  if (!start) return;
  const day = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Jakarta" });
  if (day.format(date) < day.format(start)) {
    throw new ApiError("PROGRAM_NOT_STARTED", "Tanggal pelaksanaan mendahului tanggal mulai kegiatan. Periksa jadwal dan sesuaikan jika pekerjaan dimajukan.", 409);
  }
}

export const programActions = {
  async addProgress(
    programId: number, raw: CreateProgressInput, userId: number, _userName: string,
    operationId: string | null = null,
  ) {
    void _userName;
    if (operationId !== null && !/^[!-~]{1,128}$/.test(operationId)) {
      throw new ApiError("VALIDATION_ERROR", "Idempotency-Key harus berisi 1–128 karakter ASCII tanpa spasi.", 400);
    }
    const input = { ...raw };
    const date = parseDate(input.tanggal);
    sanitizeInputObject(input);
    const requested = roundVolume(input.nilai);
    if (!Number.isFinite(requested) || input.nilai < 0 || (input.nilai > 0 && requested === 0)) {
      throw new ApiError("VALIDATION_ERROR", "Nilai progres harus nol atau minimal 0,001.", 400);
    }
    if (input.status === ProgramStatus.SELESAI_DIKERJAKAN) {
      throw new ApiError("PROGRESS_NOT_READY_TO_COMPLETE", "Gunakan aksi Selesai untuk menyelesaikan kegiatan.", 409);
    }
    if (input.foto && !input.storageKey) {
      throw new ApiError("INVALID_PROGRESS_UPLOAD", "Unggah foto dokumentasi terlebih dahulu.", 400);
    }
    const keys = input.storageKey?.split(",").map((key) => key.trim()).join(",") || null;
    return prisma.$transaction(async (tx) => {
      const program = await lockProgram(tx, programId);
      // Saat respons hilang, draf bisa sudah terpakai dan kegiatan bisa sudah
      // selesai. Periksa pengelola dan bukti transaksi sebelum validasi kiriman baru.
      const actor = await assertLockedProgramManager(tx, program, userId);
      if (operationId) {
        const prior = await tx.programProgress.findUnique({
          where: { programId_reportedById_operationId: { programId, reportedById: userId, operationId } },
        });
        if (prior) {
          if (prior.tanggal.getTime() !== date.getTime() || prior.tahap !== input.tahap ||
              Number(prior.volume) !== requested || prior.satuan !== input.satuan ||
              prior.keterangan !== input.keterangan || prior.storageKey !== keys ||
              prior.requestedStatus !== input.status) {
            throw new ApiError("IDEMPOTENCY_CONFLICT", "ID pengiriman sudah digunakan untuk laporan berbeda.", 409);
          }
          const current = await tx.program.findUniqueOrThrow({ where: { id: programId }, select: programActionSelect });
          const history = current.histories.find((row) => row.id === prior.historyId);
          return { program: current, history, progress: prior };
        }
      }
      if (program.status === ProgramStatus.SELESAI_DIKERJAKAN) {
        throw new ApiError("PROGRAM_COMPLETED", "Kegiatan sudah selesai dan tidak dapat diubah.", 409);
      }
      const target = Number(program.target ?? 0);
      if (target <= 0) throw new ApiError("TARGET_BELUM_DITETAPKAN", "Tetapkan target positif sebelum melaporkan progres.", 409);
      if (canonicalUnit(input.satuan) !== canonicalUnit(program.satuan)) throw new ApiError("VALIDATION_ERROR", "Satuan progres harus sama dengan satuan kegiatan.", 400);
      assertStarted(program.tanggalMulai, date);
      const cumulative = cumulativeVolume(Number(program.realisasi ?? 0), requested);
      if (cumulative > target) {
        throw new ApiError("PROGRESS_EXCEEDS_TARGET", `Realisasi kumulatif (${cumulative}) melebihi target program (${target}).`, 400);
      }
      const status = cumulative > 0 || program.status === ProgramStatus.SEDANG_DIKERJAKAN || input.status === ProgramStatus.SEDANG_DIKERJAKAN
        ? ProgramStatus.SEDANG_DIKERJAKAN : ProgramStatus.BELUM_DIKERJAKAN;
      const uploads = await resolveProgressUploads(tx, programId, userId, keys);
      const { foto, storageKey, originalName } = photoMetadata(uploads);
      const details = { tanggal: date, tahap: input.tahap, satuan: input.satuan, keterangan: input.keterangan, storageKey, originalName };
      const history = await tx.programHistory.create({
        data: {
          programId, ...details, nilai: requested, foto,
          penginput: actor.nama, inputById: userId, status,
        },
      });
      const progressData = {
        ...details, operationId, historyId: history.id, requestedStatus: input.status,
        volume: requested, persentase: Math.min(100, (requested / target) * 100),
        reportedById: userId, status: ProgressStatus.DIVERIFIKASI, verifiedAt: new Date(),
      };
      // Gabungkan seluruh foto ke satu laporan dan lepaskan draft lainnya.
      const progress = uploads.length
        ? await tx.programProgress.update({ where: { id: uploads[0].id }, data: progressData })
        : await tx.programProgress.create({ data: { programId, ...progressData } });
      if (uploads.length > 1) {
        await tx.programProgress.deleteMany({
          where: {
            id: { in: uploads.slice(1).map((upload) => upload.id) },
            programId, reportedById: userId, status: ProgressStatus.DRAFT,
          },
        });
      }
      const updated = await tx.program.update({
        where: { id: programId },
        data: {
          update: date.toISOString(), catatan: input.keterangan, sumber: "Input progres Operator",
          realisasi: cumulative, realisasiVolume: cumulative, status,
        },
        select: programActionSelect,
      });
      return { program: updated, history, progress };
    });
  },

  async addCost(programId: number, input: CreateCostInput, userId: number, _userName: string, document?: CompletedUpload) {
    void _userName; // Display names are resolved from the current active actor under lock.
    const date = parseDate(input.tanggal);
    // Sanitasi input teks dari client untuk mencegah XSS/injection.
    sanitizeInputObject(input as Record<string, unknown>);
    return prisma.$transaction(async (tx) => {
      // Lock program row untuk mencegah race condition pada cek pagu.
      const locked = await tx.$queryRawUnsafe<Array<{ id: number; pagu: unknown; penggunaan: unknown; status: string }>>(
        `SELECT id, pagu, penggunaan, status FROM Program WHERE id = ? FOR UPDATE`,
        programId,
      );
      if (!locked || locked.length === 0) {
        throw new ApiError("PROGRAM_NOT_FOUND", "Program tidak ditemukan.", 404);
      }
      const program = await tx.program.findFirst({ where: { id: programId, deletedAt: null } });
      if (!program) throw new ApiError("PROGRAM_NOT_FOUND", "Program tidak ditemukan.", 404);
      const actor = await assertLockedProgramEditor(tx, program, userId);
      if (fromDbLabel(PROGRAM_STATUS_FROM_DB, locked[0].status) === ProgramStatus.SELESAI_DIKERJAKAN) {
        throw new ApiError("PROGRAM_COMPLETED", "Program yang sudah selesai tidak dapat diubah.", 409);
      }
      if (Number(program.pagu) <= 0) throw new ApiError("PAGU_BELUM_DITETAPKAN", "Tetapkan pagu anggaran sebelum mengajukan biaya.", 409);
      if (!Number.isFinite(input.nominal) || input.nominal < 0) throw new ApiError("VALIDATION_ERROR", "Nominal biaya harus berupa angka nol atau lebih.", 400);
      const nextUsage = Number(program.penggunaan ?? 0) + input.nominal;
      if (nextUsage > Number(program.pagu)) {
        throw new ApiError("COST_EXCEEDS_BUDGET", "Penggunaan biaya melebihi pagu program.", 400);
      }
      const cost = await tx.programCost.create({
        data: {
          programId,
          tanggal: date,
          uraian: input.uraian,
          nominal: input.nominal,
          input: actor.nama,
          inputById: userId,
          bukti: Boolean(document || input.bukti),
          ...(document ? { documents: { create: { ...document, uploadedById: userId } } } : {}),
        },
      });
      // Penggunaan anggaran hanya bertambah saat biaya DIVERIFIKASI (di cost repository.verify),
      // bukan saat dibuat (DIAJUKAN). Biaya yang ditolak tidak pernah memakan pagu.
      return { program, cost };
    });
  },

  async markComplete(programId: number, userId: number, _userName: string, storageKey: string | null = null) {
    void _userName;
    return prisma.$transaction(async (tx) => {
      const program = await lockProgram(tx, programId);
      // Foto yang sama dari pelapor yang sama menandai percobaan ulang.
      if (program.status === ProgramStatus.SELESAI_DIKERJAKAN && storageKey) {
        await assertLockedProgramManager(tx, program, userId);
        const prior = await tx.programHistory.findFirst({
          where: { programId, inputById: userId, status: ProgramStatus.SELESAI_DIKERJAKAN, storageKey },
          select: { id: true },
        });
        if (prior) {
          const current = await tx.program.findUniqueOrThrow({ where: { id: programId }, select: programActionSelect });
          return { program: current };
        }
        throw new ApiError("PROGRAM_COMPLETED", "Kegiatan sudah selesai dan tidak dapat diubah.", 409);
      }
      const actor = await assertLockedProgramEditor(tx, program, userId);
      const date = new Date();
      assertStarted(program.tanggalMulai, date);
      // Operator wajib telah menetapkan pagu bersama CV sebelum program selesai.
      if (Number(program.pagu ?? 0) <= 0) {
        throw new ApiError(
          "PAGU_BELUM_DITETAPKAN",
          "Pagu anggaran belum ditetapkan oleh operator bersama CV. Program tidak dapat diselesaikan sebelum pagu ditetapkan.",
          409,
        );
      }
      if (Number(program.target) <= 0) throw new ApiError("TARGET_BELUM_DITETAPKAN", "Tetapkan target positif sebelum menyelesaikan kegiatan.", 409);
      if (Number(program.realisasi) < Number(program.target)) {
        throw new ApiError("PROGRAM_NOT_READY_TO_COMPLETE", "Realisasi belum mencapai target.", 409);
      }
      const pendingCost = await tx.programCost.findFirst({
        where: { programId, status: "DIAJUKAN" },
        select: { id: true },
      });
      if (pendingCost) {
        throw new ApiError("PENDING_COSTS", "Proses semua pengajuan biaya yang menunggu verifikasi sebelum menyelesaikan kegiatan.", 409);
      }
      const uploads = await resolveProgressUploads(tx, programId, userId, storageKey);
      await tx.programHistory.create({
        data: {
          programId,
          tanggal: date,
          tahap: "Penyelesaian kegiatan",
          nilai: Number(program.realisasi),
          satuan: program.satuan,
          keterangan: "Kegiatan ditandai selesai. Pagu anggaran terpakai penuh.",
          ...photoMetadata(uploads),
          penginput: actor.nama,
          inputById: userId,
          status: ProgramStatus.SELESAI_DIKERJAKAN,
        },
      });
      // Riwayat memegang bukti penyelesaian. Jangan menambah volume progres lagi.
      if (uploads.length) {
        await tx.programProgress.deleteMany({
          where: {
            id: { in: uploads.map((upload) => upload.id) },
            programId, reportedById: userId, status: ProgressStatus.DRAFT,
          },
        });
      }
      const updated = await tx.program.update({
        where: { id: programId },
        data: {
          status: ProgramStatus.SELESAI_DIKERJAKAN,
          update: date.toISOString(),
          // tanggalSelesai adalah jadwal. Waktu aktual tercatat pada riwayat penyelesaian.
          // Saat program selesai, pagu anggaran otomatis terpakai penuh.
          penggunaan: program.pagu,
          penggunaanBiaya: program.pagu,
        },
        select: programActionSelect,
      });
      return { program: updated };
    });
  },
};
