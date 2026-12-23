import { ApiError } from "@/lib/http/api-error";
import type { Prisma, Program } from "@/generated/prisma/client";
import type { CreateProgramInput, UpdateProgramInput } from "./program.types";
import { canonicalUnit, roundVolume } from "./program-volume";

export { canonicalUnit };

export const activeAssignmentStatuses = ["DITUGASKAN", "DITERIMA"] as const;

/** All existing-program mutations acquire this lock before reading mutable state. */
export async function lockProgram(tx: Prisma.TransactionClient, id: number) {
  await tx.$queryRawUnsafe(`SELECT id FROM Program WHERE id = ? FOR UPDATE`, id);
  const program = await tx.program.findFirst({ where: { id, deletedAt: null } });
  if (!program) throw new ApiError("PROGRAM_NOT_FOUND", "Kegiatan tidak ditemukan.", 404);
  return program;
}

export async function requireActiveProgramActor(
  tx: Prisma.TransactionClient, id: number, roles: Array<"ADMIN" | "OPERATOR">,
) {
  if (!Number.isSafeInteger(id) || id <= 0) throw new ApiError("FORBIDDEN", "Identitas pengguna tidak valid.", 403);
  const actor = await tx.user.findFirst({
    where: { id, isActive: true, deletedAt: null, role: { in: roles } },
    select: { id: true, nama: true, role: true },
  });
  if (!actor) throw new ApiError("FORBIDDEN", "Pengguna tidak aktif atau tidak berwenang mengubah kegiatan.", 403);
  if (roles.length === 1 && roles[0] === "OPERATOR") await lockEligibleOperator(tx, id);
  return actor;
}

export async function assertLockedProgramManager(tx: Prisma.TransactionClient, program: Program, actorId: number) {
  const actor = await requireActiveProgramActor(tx, actorId, ["ADMIN", "OPERATOR"]);
  if (actor.role !== "ADMIN" && program.operatorPengelolaId !== actor.id) {
    throw new ApiError("FORBIDDEN", "Anda bukan operator pengelola kegiatan ini.", 403);
  }
  return actor;
}

export async function assertLockedProgramEditor(tx: Prisma.TransactionClient, program: Program, actorId: number) {
  const actor = await assertLockedProgramManager(tx, program, actorId);
  if (program.status === "SELESAI_DIKERJAKAN") {
    throw new ApiError("PROGRAM_COMPLETED", "Kegiatan sudah selesai dan tidak dapat diubah.", 409);
  }
  return actor;
}

function validation(message: string): never {
  throw new ApiError("VALIDATION_ERROR", message, 400);
}
const equalVolume = (a: number, b: number) => Math.abs(a - b) <= 0.0005;

/** Canonical target + merged-state invariants, shared by POST, PATCH and PUT. */
export function normalizeProgramMutation<T extends CreateProgramInput | UpdateProgramInput>(input: T, existing?: Program): T {
  const result = { ...input };
  for (const key of ["panjang", "lebarJalan", "tinggi"] as const) {
    if (typeof input[key] === "number") result[key] = roundVolume(input[key]);
  }
  const targetSupplied = input.target !== undefined || input.targetVolume !== undefined;
  if (input.target !== undefined && input.targetVolume != null && !equalVolume(input.target, input.targetVolume)) {
    validation("Target dan target volume harus sama; target adalah nilai acuan kegiatan.");
  }
  if (targetSupplied) {
    const value = input.target ?? input.targetVolume;
    if (value == null || !Number.isFinite(value) || value < 0) validation("Target harus berupa angka nol atau lebih.");
    result.target = roundVolume(value);
    result.targetVolume = result.target;
    if (value > 0 && result.target === 0) validation("Target positif minimal 0,001 sesuai presisi volume kegiatan.");
  }
  const target = Number(result.target ?? existing?.target ?? 0);
  const reason = (input as UpdateProgramInput).targetChangeReason?.trim();
  if (existing && Number(existing.targetAwal) > 0 && input.targetAwal !== undefined && !equalVolume(input.targetAwal, Number(existing.targetAwal))) {
    validation("Target awal merupakan baseline historis dan tidak dapat ditimpa. Gunakan penyesuaian target berjalan dengan alasan.");
  }
  const realisasi = Number(existing?.realisasi ?? existing?.realisasiVolume ?? 0);
  if (target < realisasi) throw new ApiError("TARGET_BELOW_REALISASI", "Target tidak boleh lebih kecil dari realisasi.", 400);
  if (targetSupplied && target <= 0 && existing && (Number(existing.target) > 0 || Number(existing.targetAwal) > 0)) {
    validation("Target yang telah ditetapkan harus tetap lebih besar dari nol.");
  }
  if (existing && Number(existing.target) > 0 && !equalVolume(target, Number(existing.target)) && !reason) {
    throw new ApiError("TARGET_CHANGE_REASON_REQUIRED", "Alasan penyesuaian target wajib diisi.", 400);
  }
  const pagu = Number(input.pagu ?? existing?.pagu ?? 0);
  if (pagu < Number(existing?.penggunaan ?? existing?.penggunaanBiaya ?? 0)) {
    throw new ApiError("PAGU_BELOW_USAGE", "Pagu tidak boleh lebih kecil dari penggunaan biaya.", 400);
  }
  const kontrak = input.nilaiKontrak !== undefined ? input.nilaiKontrak : existing?.nilaiKontrak;
  if (kontrak != null && Number(kontrak) > pagu) validation("Nilai kontrak tidak boleh melebihi pagu anggaran.");
  const start = input.tanggalMulai !== undefined ? input.tanggalMulai : existing?.tanggalMulai;
  const end = input.tanggalSelesai !== undefined ? input.tanggalSelesai : existing?.tanggalSelesai;
  if ((start && Number.isNaN(new Date(start).getTime())) || (end && Number.isNaN(new Date(end).getTime()))) validation("Tanggal kegiatan tidak valid.");
  if (start && end && new Date(start).getTime() > new Date(end).getTime()) validation("Tanggal mulai tidak boleh setelah tanggal selesai.");

  const unit = canonicalUnit(input.satuan ?? existing?.satuan ?? "");
  if (existing && realisasi > 0 && unit !== canonicalUnit(existing.satuan)) {
    validation("Satuan tidak dapat diubah setelah ada realisasi. Gunakan alur konversi satuan yang tercatat.");
  }
  if (existing && realisasi > 0 && input.targetAwal !== undefined && !equalVolume(input.targetAwal, Number(existing.targetAwal))) {
    validation("Target awal merupakan baseline historis dan tidak dapat diubah setelah ada realisasi.");
  }
  const dimensionChanged = ["panjang", "lebarJalan", "tinggi", "satuan"].some((key) => {
    const field = key as "panjang" | "lebarJalan" | "tinggi" | "satuan";
    if (field === "satuan") return input.satuan !== undefined && canonicalUnit(input.satuan) !== canonicalUnit(existing?.satuan ?? "");
    return input[field] !== undefined && String(input[field] ?? "") !== String(existing?.[field] ?? "");
  });
  if (existing && realisasi > 0 && dimensionChanged) validation("Dimensi baseline tidak dapat diubah setelah ada realisasi.");
  const dimensionFields = unit === "m'" ? ["panjang"] as const
    : unit === "m2" || unit === "ha" ? ["panjang", "lebarJalan"] as const
    : unit === "m3" ? ["panjang", "lebarJalan", "tinggi"] as const : [];
  if (!existing || dimensionChanged || (Number(existing.targetAwal) <= 0 && (input.targetAwal !== undefined || targetSupplied))) {
    if (dimensionFields.length) {
      const dims = dimensionFields.map((key) => Number(input[key] !== undefined ? input[key] : existing?.[key] ?? 0));
      const complete = dims.every((value) => Number.isFinite(value) && value > 0);
      if (!complete && (target > 0 || Number(input.targetAwal ?? existing?.targetAwal ?? 0) > 0)) validation("Lengkapi dimensi positif sesuai satuan kegiatan sebelum menetapkan target.");
      if (complete) {
        const baseline = roundVolume(dims.map(roundVolume).reduce((a, b) => a * b, 1) / (unit === "ha" ? 10000 : 1));
        if (!Number.isFinite(baseline) || baseline <= 0) validation("Volume dimensi kegiatan tidak valid.");
        if (input.targetAwal !== undefined && !equalVolume(input.targetAwal, baseline)) validation("Target awal harus sesuai hasil perhitungan dimensi dan satuan.");
        if ((!existing || Number(existing.targetAwal) <= 0) && !equalVolume(target, baseline)) validation("Target awal kegiatan harus sesuai hasil perhitungan dimensi dan satuan.");
        if (existing && Number(existing.targetAwal) > 0 && !equalVolume(baseline, Number(existing.targetAwal))) {
          validation("Dimensi tidak boleh menimpa baseline target awal yang telah tersimpan.");
        }
        if (!existing || Number(existing.targetAwal) <= 0) result.targetAwal = baseline;
      }
    } else if (!existing || Number(existing.targetAwal) <= 0) {
      if (input.targetAwal !== undefined && !equalVolume(input.targetAwal, target)) validation("Target awal harus sama dengan target saat penetapan awal kegiatan.");
      result.targetAwal = target;
    }
  }
  return result;
}
export async function recordTargetChange(tx: Prisma.TransactionClient, existing: Program, input: UpdateProgramInput, actorId: number, actorName: string) {
  const next = Number(input.target ?? existing.target);
  const baseline = Number(input.targetAwal ?? existing.targetAwal);
  if (next === Number(existing.target) && baseline === Number(existing.targetAwal)) return;
  const reason = input.targetChangeReason?.trim() || "Penetapan target awal kegiatan";
  await tx.programHistory.create({ data: {
    programId: existing.id, tanggal: new Date(), tahap: "Penyesuaian target pekerjaan", nilai: 0,
    satuan: input.satuan ?? existing.satuan, penginput: actorName, inputById: actorId,
    keterangan: `Target: ${existing.target} → ${next}; baseline: ${existing.targetAwal} → ${baseline}. Alasan: ${reason}`,
    status: existing.status,
  } });
  await tx.auditLog.create({ data: {
    userId: actorId, action: "UPDATE_TARGET", entity: "Program", entityId: String(existing.id),
    details: { oldTarget: Number(existing.target), newTarget: next, oldBaseline: Number(existing.targetAwal), newBaseline: baseline, reason },
  } });
}
export function assertProgramPatchFields(input: UpdateProgramInput, role: string) {
  const blocked = ["realisasi", "realisasiVolume", "penggunaan", "penggunaanBiaya", "status", "createdById"];
  if (blocked.some((key) => (input as Record<string, unknown>)[key] !== undefined)) {
    throw new ApiError("FORBIDDEN", "Gunakan aksi progres, biaya, atau selesai untuk mengubah data alur kerja.", 403);
  }
  if (role !== "ADMIN") {
    const allowed = new Set([
      "nama", "namaKegiatan", "kategori", "lokasi", "kecamatan", "desaKelurahan", "detailLokasi",
      "satuan", "target", "targetAwal", "targetVolume", "targetChangeReason", "penyedia", "direktur", "noKontrak",
      "jadwal", "periode", "lebarJalan", "panjang", "tinggi", "kondisiJalan", "tanggalMulai", "tanggalSelesai",
      "catatan", "sumber", "update", "pagu", "nilaiKontrak",
    ]);
    if (Object.keys(input).some((key) => !allowed.has(key) && (input as Record<string, unknown>)[key] !== undefined)) {
      throw new ApiError("FORBIDDEN", "Operator hanya dapat mengubah data teknis, jadwal, periode, dan anggaran kegiatan miliknya.", 403);
    }
  }
}

// A locking read sees the latest role even after an earlier transaction snapshot.
export async function lockEligibleOperator(tx: Prisma.TransactionClient, id: number) {
  const rows = await tx.$queryRawUnsafe<Array<{ id: number }>>(
    "SELECT id FROM `User` WHERE id = ? AND role = ? AND isActive = true AND deletedAt IS NULL FOR UPDATE",
    id, "Operator",
  );
  if (!rows.length) throw new ApiError("OPERATOR_NOT_FOUND", "Operator tidak ditemukan atau tidak aktif.", 404);
}
