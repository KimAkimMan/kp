import { prisma } from "@/lib/prisma";
import { ApiError } from "@/lib/http/api-error";
import { ProgramAssignmentStatus } from "@/generated/prisma/client";
import type { CreateProgramInput } from "./program.types";
import type { ProgramListFilters, UpdateProgramInput } from "./program.types";
import { publicUserSelect } from "../auth/auth.repository";
import { lockProgram, requireActiveProgramActor, assertLockedProgramEditor, normalizeProgramMutation, recordTargetChange, assertProgramPatchFields } from "./program-mutation.guard";
import { assignProgramOwner, inspectActiveAssignments } from "./program-ownership";

function programWriteData<T extends object, K extends keyof T>(input: T, omitted: readonly K[]): Omit<T, K> {
  return Object.fromEntries(Object.entries(input).filter(([key, value]) => value !== undefined && !omitted.includes(key as K))) as Omit<T, K>;
}

export const programRepository = {
  async findMany(filters: ProgramListFilters = {}) {
    const where = {
      ...(filters.operatorId === undefined
        ? {}
        : {
            OR: [
              { operatorPengelolaId: filters.operatorId },
              { operatorPengelolaId: null },
            ],
          }),
      ...(filters.status === undefined ? {} : { status: filters.status }),
      ...(filters.kecamatan === undefined ? {} : { kecamatan: filters.kecamatan }),
      ...(filters.search === undefined
        ? {}
        : {
            AND: [
              {
                OR: [
                  { kode: { contains: filters.search } },
                  { nama: { contains: filters.search } },
                  { lokasi: { contains: filters.search } },
                ],
              },
            ],
          }),
    };
    const [items, total] = await Promise.all([
      prisma.program.findMany({
        where: { ...where, deletedAt: null },
        include: {
          operator: { select: publicUserSelect },
          histories: true,
          progressEntries: true,
          costs: true,
          assignments: { orderBy: { assignedAt: "desc" } },
        },
        orderBy: { createdAt: "desc" },
        ...(filters.pagination === undefined
          ? {}
          : { skip: filters.pagination.skip, take: filters.pagination.pageSize }),
      }),
      prisma.program.count({ where: { ...where, deletedAt: null } }),
    ]);
    return { items, total };
  },

  /** Kegiatan yang boleh tampil di publik: aktif, sudah ditugaskan, dan sedang/selesai dikerjakan. */
  findPublicEligible() {
    return prisma.program.findMany({
      where: {
        deletedAt: null,
        operatorPengelolaId: { not: null },
        status: { in: ["SEDANG_DIKERJAKAN", "SELESAI_DIKERJAKAN"] },
      },
      select: {
        id: true,
        kode: true,
        nama: true,
        kategori: true,
        lokasi: true,
        kecamatan: true,
        desaKelurahan: true,
        detailLokasi: true,
        status: true,
        satuan: true,
        target: true,
        realisasi: true,
        pagu: true,
        penggunaan: true,
        periode: true,
        createdAt: true,
        updatedAt: true,
        operator: { select: { nama: true } },
      },
    });
  },

  findById(id: number) {
    return prisma.program.findFirst({
      where: { id, deletedAt: null },
      include: {
        operator: { select: publicUserSelect },
        histories: true,
        progressEntries: true,
        costs: true,
        assignments: { orderBy: { assignedAt: "desc" } },
        surveys: true,
        adviceRecords: true,
      },
    });
  },

  async create(input: CreateProgramInput) {
    const createdById = input.createdById;
    if (!createdById) throw new ApiError("FORBIDDEN", "Pelaku pembuatan kegiatan wajib diketahui.", 403);
    return prisma.$transaction(async (tx) => {
      await requireActiveProgramActor(tx, createdById, ["ADMIN"]);
      const normalized = normalizeProgramMutation(input);
      const data = programWriteData(normalized, ["targetChangeReason"] as const);
      const operator = input.operatorPengelolaId == null ? null
        : await requireActiveProgramActor(tx, input.operatorPengelolaId, ["OPERATOR"]);
      const recentDuplicate = await tx.program.findFirst({ where: {
        deletedAt: null, createdById, nama: input.nama, kategori: input.kategori,
        lokasi: input.lokasi, periode: input.periode, satuan: input.satuan,
        target: normalized.target, pagu: input.pagu ?? 0,
        createdAt: { gte: new Date(Date.now() - 300_000) },
      }, orderBy: { createdAt: "desc" } });
      if (recentDuplicate) return { program: recentDuplicate, isDuplicate: true };
      const program = await tx.program.create({ data: {
        ...data, createdById, namaKegiatan: input.namaKegiatan ?? input.nama,
        operatorPengelolaId: operator?.id ?? null, operatorPengelola: operator?.nama ?? null,
        targetAwal: normalized.targetAwal ?? normalized.target, targetVolume: normalized.target,
        realisasi: 0, realisasiVolume: 0, penggunaan: 0, penggunaanBiaya: 0,
        status: "BELUM_DIKERJAKAN", pagu: input.pagu ?? 0, nilaiKontrak: input.nilaiKontrak ?? null,
        update: input.update ?? "Belum ada pembaruan", sumber: input.sumber ?? "Input API", catatan: input.catatan ?? "",
      } });
      if (operator) await tx.programAssignment.create({ data: {
        programId: program.id, operatorId: operator.id, assignedById: createdById,
        status: "DITUGASKAN", notes: input.catatan ?? null, assignedAt: new Date(),
      } });
      if (operator) await tx.auditLog.create({ data: {
        userId: createdById, action: "ASSIGN", entity: "Program", entityId: String(program.id),
        details: { oldOwnerId: null, newOwnerId: operator.id, reason: input.catatan ?? null },
      } });
      return { program, isDuplicate: false };
    });
  },

  async upsertByKode(input: CreateProgramInput, createdById: number) {
    return prisma.$transaction(async (tx) => {
      // Locate and lock by the unique code before reading any mutable program state.
      await tx.$queryRawUnsafe(`SELECT id FROM Program WHERE kode = ? FOR UPDATE`, input.kode);
      const existing = await tx.program.findFirst({ where: { kode: input.kode, deletedAt: null } });
      const actor = await requireActiveProgramActor(tx, createdById, ["ADMIN"]);
      if (existing) {
        await assertLockedProgramEditor(tx, existing, actor.id);
        if (input.operatorPengelolaId !== undefined && input.operatorPengelolaId !== existing.operatorPengelolaId) {
          throw new ApiError("USE_PROGRAM_UPDATE", "Alih penugasan harus melalui pembaruan kegiatan dengan alasan atau endpoint penugasan.", 409);
        }
        const normalized = normalizeProgramMutation(input, existing);
        const data = programWriteData(normalized, ["targetChangeReason", "operatorPengelolaId", "operatorPengelola", "createdById",
          "realisasi", "realisasiVolume", "penggunaan", "penggunaanBiaya", "status"] as const);
        const program = await tx.program.update({ where: { id: existing.id, deletedAt: null }, data });
        await recordTargetChange(tx, existing, normalized, actor.id, actor.nama);
        return { program, created: false };
      }
      const normalized = normalizeProgramMutation(input);
      const data = programWriteData(normalized, ["targetChangeReason"] as const);
      const operator = input.operatorPengelolaId == null ? null
        : await requireActiveProgramActor(tx, input.operatorPengelolaId, ["OPERATOR"]);
      const program = await tx.program.create({ data: {
        ...data, createdById, namaKegiatan: input.namaKegiatan ?? input.nama,
        operatorPengelolaId: operator?.id ?? null, operatorPengelola: operator?.nama ?? null,
        targetAwal: normalized.targetAwal ?? normalized.target, targetVolume: normalized.target,
        pagu: input.pagu ?? 0, nilaiKontrak: input.nilaiKontrak ?? null,
        realisasi: 0, realisasiVolume: 0, penggunaan: 0, penggunaanBiaya: 0, status: "BELUM_DIKERJAKAN",
        update: input.update ?? "Belum ada pembaruan", sumber: input.sumber ?? "Input API", catatan: input.catatan ?? "",
      } });
      if (operator) await tx.programAssignment.create({ data: {
        programId: program.id, operatorId: operator.id, assignedById: createdById,
        status: "DITUGASKAN", notes: input.catatan ?? null, assignedAt: new Date(),
      } });
      if (operator) await tx.auditLog.create({ data: {
        userId: createdById, action: "ASSIGN", entity: "Program", entityId: String(program.id),
        details: { oldOwnerId: null, newOwnerId: operator.id, reason: input.catatan ?? null },
      } });
      return { program, created: true };
    });
  },

  async claim(id: number, operatorId: number, _operatorName: string, assignedById: number) {
    return prisma.$transaction(async (tx) => {
      await tx.$queryRawUnsafe(`SELECT id FROM Program WHERE id = ? FOR UPDATE`, id);
      const program = await tx.program.findFirst({ where: { id, deletedAt: null } });
      if (!program) return null;
      const operator = await requireActiveProgramActor(tx, operatorId, ["OPERATOR"]);
      if (program.status === "SELESAI_DIKERJAKAN") throw new ApiError("PROGRAM_COMPLETED", "Kegiatan sudah selesai.", 409);
      if (program.operatorPengelolaId !== null && program.operatorPengelolaId !== operatorId) return false;
      const active = await inspectActiveAssignments(tx, program);
      const oldOwnerId = program.operatorPengelolaId;
      if (assignedById !== operatorId) throw new ApiError("FORBIDDEN", "Operator tidak dapat mengambil kegiatan atas nama pengguna lain.", 403);
      if (oldOwnerId === null) {
        const claimed = await tx.program.updateMany({
          where: { id, deletedAt: null, operatorPengelolaId: null },
          data: { operatorPengelolaId: operatorId, operatorPengelola: operator.nama },
        });
        if (claimed.count !== 1) return false;
      }
      if (!active.length) await tx.programAssignment.create({ data: {
        programId: id, operatorId, assignedById, status: ProgramAssignmentStatus.DITERIMA, acceptedAt: new Date(),
      } });
      if (oldOwnerId === null || !active.length) await tx.auditLog.create({ data: {
        userId: operatorId, action: "CLAIM", entity: "Program", entityId: String(id),
        details: { oldOwnerId, newOwnerId: operatorId, reason: "Pengambilan kegiatan oleh operator" },
      } });
      // An existing DITUGASKAN remains DITUGASKAN; explicit accept acknowledges it.
      return tx.program.findUnique({ where: { id }, include: {
        operator: { select: publicUserSelect }, histories: true, progressEntries: true, costs: true, assignments: true,
      } });
    });
  },

  async update(id: number, input: UpdateProgramInput, actorId: number) {
    return prisma.$transaction(async (tx) => {
      const existing = await lockProgram(tx, id);
      const actor = await assertLockedProgramEditor(tx, existing, actorId);
      const normalized = normalizeProgramMutation(input, existing);
      const { assignmentNotes, operatorPengelolaId } = normalized;
      const data = programWriteData(normalized, ["targetChangeReason", "assignmentNotes", "operatorPengelolaId", "operatorPengelola", "createdById"] as const);
      assertProgramPatchFields(input, actor.role);
      if (operatorPengelolaId !== undefined && operatorPengelolaId !== existing.operatorPengelolaId) {
        await assignProgramOwner(tx, existing, operatorPengelolaId, actor.id, assignmentNotes);
      }
      const program = await tx.program.update({ where: { id, deletedAt: null }, data: {
        ...data,
        ...(input.tanggalMulai === undefined ? {} : { tanggalMulai: input.tanggalMulai ? new Date(input.tanggalMulai) : null }),
        ...(input.tanggalSelesai === undefined ? {} : { tanggalSelesai: input.tanggalSelesai ? new Date(input.tanggalSelesai) : null }),
      }, include: { operator: { select: publicUserSelect }, histories: true, costs: true } });
      await recordTargetChange(tx, existing, normalized, actor.id, actor.nama);
      return program;
    });
  },

  async delete(id: number, deletedById: number) {
    return prisma.$transaction(async (tx) => {
      await lockProgram(tx, id);
      await requireActiveProgramActor(tx, deletedById, ["ADMIN"]);
      // Soft deletion preserves survey conversion metadata, links, and all histories (K07).
      return tx.program.update({ where: { id, deletedAt: null }, data: { deletedAt: new Date(), deletedById },
        select: { id: true, deletedAt: true } });
    });
  },

  /** Foto progres yang sudah DIVERIFIKASI pada program yang boleh tampil publik. */
  findVerifiedProgressPhotos() {
    return prisma.programProgress.findMany({
      where: {
        status: "DIVERIFIKASI",
        storageKey: { not: null },
        program: {
          deletedAt: null,
          operatorPengelolaId: { not: null },
          status: { in: ["SEDANG_DIKERJAKAN", "SELESAI_DIKERJAKAN"] },
        },
      },
      select: {
        id: true,
        storageKey: true,
        originalName: true,
        keterangan: true,
        verifiedAt: true,
        createdAt: true,
        program: {
          select: { id: true, kode: true, nama: true, kategori: true, lokasi: true, status: true },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 200,
    });
  },

  async findDocumentationPhotos() {
    // Program yang sudah selesai atau sedang dikerjakan dan memiliki operator pengelola
    // (dapat divisualisasikan publik sebagai dokumentasi kegiatan)
    const programs = await prisma.program.findMany({
      where: {
        deletedAt: null,
        status: { in: ["SELESAI_DIKERJAKAN", "SEDANG_DIKERJAKAN"] },
        operatorPengelolaId: { not: null },
      },
      select: {
        id: true,
        kode: true,
        nama: true,
        kategori: true,
        lokasi: true,
        kecamatan: true,
        desaKelurahan: true,
        status: true,
        updatedAt: true,
      },
      orderBy: { updatedAt: "desc" },
      take: 50,
    });

    if (programs.length === 0) return [];

    const programIds = programs.map((p) => p.id);

    // Ambil survey yang terhubung ke program (lewat surveyProgramLink atau programId langsung)
    const surveyLinks = await prisma.surveyProgramLink.findMany({
      where: {
        programId: { in: programIds },
      },
      select: {
        surveyId: true,
        programId: true,
      },
    });

    // Jika tidak ada link, coba survey dengan programId langsung (fallback kompatibel)
    const surveysByProgramId = await prisma.fieldSurvey.findMany({
      where: {
        programId: { in: programIds },
        deletedAt: null,
        status: { in: ["SELESAI_SURVEY", "DIVERIFIKASI", "DIKONVERSI"] },
      },
      select: {
        id: true,
        programId: true,
      },
    });

    // Survei hasil tautan juga harus lolos filter status yang sama (draft/terhapus tidak dipublikasikan)
    const linkedSurveys = surveyLinks.length
      ? await prisma.fieldSurvey.findMany({
          where: {
            id: { in: surveyLinks.map((l) => l.surveyId) },
            deletedAt: null,
            status: { in: ["SELESAI_SURVEY", "DIVERIFIKASI", "DIKONVERSI"] },
          },
          select: { id: true },
        })
      : [];

    const allSurveyIds = new Set<string>();
    for (const s of linkedSurveys) allSurveyIds.add(s.id);
    for (const s of surveysByProgramId) allSurveyIds.add(s.id);

    const surveyIds = Array.from(allSurveyIds);
    if (surveyIds.length === 0) return [];

    const photos = await prisma.surveyPhoto.findMany({
      where: {
        surveyId: { in: surveyIds },
      },
      select: {
        id: true,
        storageKey: true,
        originalName: true,
        mimeType: true,
        caption: true,
        surveyId: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    });

    // Map survey → program untuk menampilkan info kegiatan
    const surveyToProgram = new Map<string, { id: number; kode: string; nama: string; kategori: string; lokasi: string; status: string }>();
    for (const link of surveyLinks) {
      const program = programs.find((p) => p.id === link.programId);
      if (program) surveyToProgram.set(link.surveyId, program);
    }
    for (const s of surveysByProgramId) {
      const program = programs.find((p) => p.id === s.programId);
      if (program && !surveyToProgram.has(s.id)) surveyToProgram.set(s.id, program);
    }

    return photos.map((photo) => ({
      ...photo,
      program: surveyToProgram.get(photo.surveyId) ?? null,
    }));
  },
};
