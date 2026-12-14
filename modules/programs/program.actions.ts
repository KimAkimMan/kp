import { ApiError } from "@/lib/http/api-error";
import { prisma } from "@/lib/prisma";
import { ProgramStatus, ProgressStatus } from "@/generated/prisma/client";
import { sanitizeInputObject } from "./input-sanitizer";
import { fromDbLabel, PROGRAM_STATUS_FROM_DB } from "@/lib/db-status";
import { programActionSelect } from "./program-action.dto";
import { resolveProgressUploads } from "./progress-upload.guard";
import { assertLockedProgramEditor, canonicalUnit } from "./program-mutation.guard";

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

export const programActions = {
  async addProgress(programId: number, input: CreateProgressInput, userId: number, _userName: string) {
    void _userName; // Display names are resolved from the current active actor under lock.
    const date = parseDate(input.tanggal);
    // Sanitasi input teks dari client untuk mencegah XSS/injection.
    sanitizeInputObject(input as Record<string, unknown>);
    return prisma.$transaction(async (tx) => {
      // Lock program row untuk mencegah race condition: dua request concurrent
      // tidak boleh sama-sama lolos validasi PROGRESS_EXCEEDS_TARGET.
      const locked = await tx.$queryRawUnsafe<Array<{ id: number; target: unknown; status: string }>>(
        `SELECT id, target, status FROM Program WHERE id = ? FOR UPDATE`,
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
      // Validasi kumulatif: realisasi saat ini + nilai baru <= target
      const totalCurrent = Number(program.realisasi ?? 0);
      const requested = Math.round(Number(input.nilai) * 1000) / 1000;
      const target = Number(program.target ?? 0);
      if (target <= 0) throw new ApiError("TARGET_BELUM_DITETAPKAN", "Tetapkan target positif sebelum melaporkan progres.", 409);
      if (!Number.isFinite(requested) || requested < 0) throw new ApiError("VALIDATION_ERROR", "Nilai progres harus berupa angka nol atau lebih.", 400);
      if (canonicalUnit(input.satuan) !== canonicalUnit(program.satuan)) throw new ApiError("VALIDATION_ERROR", "Satuan progres harus sama dengan satuan kegiatan.", 400);
      const cumulative = Math.round((totalCurrent + requested) * 1000) / 1000;
      if (cumulative > target) {
        throw new ApiError(
          "PROGRESS_EXCEEDS_TARGET",
          `Realisasi kumulatif (${totalCurrent + requested}) melebihi target program (${target}).`,
          400,
        );
      }
      const progressStatus = input.status as ProgramStatus;
      // Operator tidak bisa menyelesaikan program lewat progres.
      // Status SELESAI_DIKERJAKAN hanya boleh ditetapkan melalui action markComplete.
      if (progressStatus === ProgramStatus.SELESAI_DIKERJAKAN) {
        throw new ApiError(
          "PROGRESS_NOT_READY_TO_COMPLETE",
          "Status selesai hanya dapat ditetapkan melalui aksi Selesai, bukan melalui input progres.",
          409,
        );
      }
      // Semua key harus sah sebelum ada penulisan history/progres.
      const uploads = await resolveProgressUploads(tx, programId, userId, input.storageKey);
      const storageKey = uploads.length > 0 ? uploads.map((upload) => upload.storageKey).join(",") : null;
      const originalName = uploads.length > 0 ? uploads.map((upload) => upload.originalName).join(",") : null;
      const history = await tx.programHistory.create({
        data: {
          programId,
          tanggal: date,
          tahap: input.tahap,
          nilai: requested,
          satuan: input.satuan,
          keterangan: input.keterangan,
          foto: input.foto ?? false,
          storageKey,
          originalName,
          penginput: actor.nama,
          inputById: userId,
          status: progressStatus,
        },
      });
      // Jika storageKey diberikan, cari progress record DRAFT yang sudah dibuat
      // oleh completeDirect (upload foto terlebih dahulu). Update record tersebut
      // agar tidak ada duplikasi progress record untuk 1 foto yang sama.
      let progress;
      if (uploads.length > 0) {
        progress = await tx.programProgress.update({
          where: { id: uploads[0].id },
          data: {
            tanggal: date,
            tahap: input.tahap,
            volume: requested,
            satuan: input.satuan,
            persentase: Number(program.target) > 0
              ? Math.min(100, (input.nilai / Number(program.target)) * 100)
              : null,
            keterangan: input.keterangan,
            reportedById: userId,
            status: ProgressStatus.DIVERIFIKASI,
            verifiedAt: new Date(),
            storageKey,
            originalName,
          },
        });
        // Pertahankan penggabungan draft multi-foto yang sudah ada.
        if (uploads.length > 1) {
          await tx.programProgress.deleteMany({
            where: {
              id: { in: uploads.slice(1).map((upload) => upload.id) },
              programId,
              reportedById: userId,
              status: ProgressStatus.DRAFT,
            },
          });
        }
      } else {
        progress = await tx.programProgress.create({
          data: {
            programId,
            tanggal: date,
            tahap: input.tahap,
            volume: requested,
            satuan: input.satuan,
            persentase:
              Number(program.target) > 0
                ? Math.min(100, (input.nilai / Number(program.target)) * 100)
                : null,
            keterangan: input.keterangan,
            reportedById: userId,
            status: ProgressStatus.DIVERIFIKASI,
            verifiedAt: new Date(),
            storageKey,
            originalName,
          },
        });
      }
      const updated = await tx.program.update({
        where: { id: programId },
        data: {
          update: date.toISOString(),
          catatan: input.keterangan,
          sumber: "Input progres Operator",
          // Realisasi diperbarui segera saat progres diajukan (langsung DIVERIFIKASI)
          // agar operator melihat capaian secara real-time. Verifikasi admin
          // hanya menyetujui atau menolak, realisasi sudah tercatat.
          realisasi: cumulative,
          realisasiVolume: cumulative,
          ...(program.status === ProgramStatus.BELUM_DIKERJAKAN
            ? { status: ProgramStatus.SEDANG_DIKERJAKAN }
            : {}),
        },
        select: programActionSelect,
      });
      return { program: updated, history, progress };
    });
  },

  async addCost(programId: number, input: CreateCostInput, userId: number, _userName: string) {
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
          bukti: input.bukti ?? false,
        },
      });
      // Penggunaan anggaran hanya bertambah saat biaya DIVERIFIKASI (di cost repository.verify),
      // bukan saat dibuat (DIAJUKAN). Biaya yang ditolak tidak pernah memakan pagu.
      return { program, cost };
    });
  },

  async markComplete(programId: number, userId: number, _userName: string, foto = false) {
    void _userName;
    return prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRawUnsafe<Array<{
        id: number;
        pagu: unknown;
        target: unknown;
        realisasi: unknown;
        status: string;
      }>>(
        `SELECT id, pagu, target, realisasi, status FROM Program WHERE id = ? FOR UPDATE`,
        programId,
      );
      if (!locked || locked.length === 0) {
        throw new ApiError("PROGRAM_NOT_FOUND", "Program tidak ditemukan.", 404);
      }
      const program = await tx.program.findFirst({
        where: { id: programId, deletedAt: null },
      });
      if (!program) throw new ApiError("PROGRAM_NOT_FOUND", "Program tidak ditemukan.", 404);
      const actor = await assertLockedProgramEditor(tx, program, userId);
      if (fromDbLabel(PROGRAM_STATUS_FROM_DB, locked[0].status) === ProgramStatus.SELESAI_DIKERJAKAN) {
        throw new ApiError("PROGRAM_COMPLETED", "Program sudah selesai.", 409);
      }
      // Operator wajib telah menetapkan pagu bersama CV sebelum program selesai.
      if (Number(locked[0].pagu ?? 0) <= 0) {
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
      const date = new Date();
      await tx.programHistory.create({
        data: {
          programId,
          tanggal: date,
          tahap: "Penyelesaian kegiatan",
          nilai: Number(locked[0].realisasi),
          satuan: program.satuan,
          keterangan: "Kegiatan ditandai selesai. Pagu anggaran terpakai penuh.",
          foto,
          penginput: actor.nama,
          inputById: userId,
          status: ProgramStatus.SELESAI_DIKERJAKAN,
        },
      });
      const updated = await tx.program.update({
        where: { id: programId },
        data: {
          status: ProgramStatus.SELESAI_DIKERJAKAN,
          update: date.toISOString(),
          tanggalSelesai: date.toISOString(),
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
