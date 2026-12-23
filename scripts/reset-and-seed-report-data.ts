import "dotenv/config";
import { prisma } from "@/lib/prisma";
import { UserRole } from "@/generated/prisma/client";
import type { AuthenticatedUser } from "@/modules/auth/auth.types";
import { programActions } from "@/modules/programs/program.actions";
import { programService } from "@/modules/programs/program.service";

const codePrefix = "UJI-LAP-2026-";
const dataSource = "Uji laporan, dibuat oleh reset-and-seed-report-data";
const seedCount = 20;
const dryRun = process.argv.includes("--dry-run");
const resetOnly = process.argv.includes("--reset-only");

const statuses = [
  "BELUM_DIKERJAKAN",
  "SEDANG_DIKERJAKAN",
  "SELESAI_DIKERJAKAN",
] as const;

type ReportSeedStatus = (typeof statuses)[number];

function statusForIndex(index: number): ReportSeedStatus {
  if (index < 7) return "BELUM_DIKERJAKAN";
  if (index < 14) return "SEDANG_DIKERJAKAN";
  return "SELESAI_DIKERJAKAN";
}

function assertExplicitConfirmation() {
  if (
    !dryRun &&
    (process.env.RESET_PROGRAM_DATA !== "true" ||
      !process.argv.includes("--confirm-reset-programs"))
  ) {
    throw new Error(
      "Dibatalkan. Eksekusi memerlukan RESET_PROGRAM_DATA=true serta --confirm-reset-programs.",
    );
  }
}

async function countProgramData() {
  const [programs, programAuditLogs] = await Promise.all([
    prisma.program.count(),
    prisma.auditLog.count({ where: { entity: "Program" } }),
  ]);
  return { programs, programAuditLogs };
}

async function resetPrograms() {
  const counts = await countProgramData();
  await prisma.$transaction(async (tx) => {
    await tx.auditLog.deleteMany({ where: { entity: "Program" } });
    await tx.program.deleteMany();
  });

  return counts;
}

async function main() {
  console.log(`Database: ${process.env.DATABASE_NAME ?? "(DATABASE_NAME belum terbaca)"}`);
  if (resetOnly) {
    const counts = await countProgramData();
    if (dryRun) {
      console.log(`DRY-RUN: akan menghapus ${counts.programs} program dan ${counts.programAuditLogs} audit log program.`);
      console.log("Tidak ada perubahan database.");
      return;
    }
    const deleted = await resetPrograms();
    console.log(`Reset selesai: ${deleted.programs} program dan ${deleted.programAuditLogs} audit log program dihapus.`);
    console.log("Akun, survey, dan master wilayah dipertahankan.");
    return;
  }

  const [admin, operator] = await Promise.all([
    prisma.user.findFirst({
      where: { role: UserRole.ADMIN, isActive: true, deletedAt: null },
      orderBy: { id: "asc" },
    }),
    prisma.user.findFirst({
      where: { role: UserRole.OPERATOR, isActive: true, deletedAt: null },
      orderBy: { id: "asc" },
    }),
  ]);

  if (!admin) throw new Error("Tidak ada akun ADMIN aktif. Buat akun admin terlebih dahulu.");
  if (!operator) throw new Error("Tidak ada akun OPERATOR aktif. Buat akun operator terlebih dahulu.");

  const [districts, categories, periods] = await Promise.all([
    prisma.kecamatan.findMany({
      select: { id: true, nama: true, villages: { select: { id: true, nama: true }, orderBy: { nama: "asc" } } },
      orderBy: { nama: "asc" },
    }),
    prisma.programCategory.findMany({ orderBy: { nama: "asc" } }),
    prisma.period.findMany({ where: { isActive: true }, orderBy: [{ tahun: "desc" }, { nama: "asc" }] }),
  ]);
  const usableDistricts = districts.filter((district) =>
    district.nama.trim() && district.villages.some((village) => village.nama.trim()),
  );
  if (usableDistricts.length < seedCount) {
    throw new Error(
      `Ditemukan ${usableDistricts.length} kecamatan dengan desa pada referensi VPS; dibutuhkan ${seedCount}. Tidak ada data yang dihapus.`,
    );
  }

  const period = periods.find((item) => item.tahun === 2026) ?? periods[0];
  const fallbackCategories = ["Jalan Lingkungan", "Drainase", "TPT", "Sanitasi"];
  const selectedDistricts = usableDistricts.slice(0, seedCount);
  const operatorActor = {
    id: operator.id,
    nama: operator.nama,
    role: UserRole.OPERATOR,
  } as const;
  const authenticatedOperator: AuthenticatedUser = {
    ...operator,
    role: UserRole.OPERATOR,
    sessionId: "report-reset-seed",
  };

  const reportPrograms = selectedDistricts.map((district, index) => {
    const number = index + 1;
    const village = district.villages.find((item) => item.nama.trim());
    if (!village) throw new Error(`Kecamatan ${district.nama} tidak memiliki desa yang valid.`);
    const category = categories.length > 0 ? categories[index % categories.length] : undefined;
    const categoryName = category?.nama ?? fallbackCategories[index % fallbackCategories.length];
    const target = 80 + (index % 5) * 20;

    return {
      kode: `${codePrefix}${String(number).padStart(3, "0")}`,
      nama: `UJI LAPORAN - ${categoryName} di Desa ${village.nama}, Kecamatan ${district.nama}`,
      namaKegiatan: `${categoryName} di Desa ${village.nama}`,
      kategori: categoryName,
      lokasi: `${village.nama}, Kecamatan ${district.nama}`,
      kecamatan: district.nama,
      kecamatanId: district.id,
      desaKelurahan: village.nama,
      villageId: village.id,
      categoryId: category?.id ?? null,
      periodId: period?.id ?? null,
      periode: String(period?.tahun ?? 2026),
      satuan: "meter",
      target,
      status: statusForIndex(index),
      pagu: 50_000_000 + number * 1_000_000,
    };
  });

  console.log(`Mode: ${dryRun ? "DRY-RUN (tidak mengubah database)" : "RESET PROGRAM + SEED"}`);
  console.log("20 lokasi resmi yang akan dipakai:");
  for (const program of reportPrograms) {
    console.log(`  ${program.kode}: ${program.desaKelurahan}, Kecamatan ${program.kecamatan} — ${program.status}`);
  }
  console.log("Pembagian status: 7 belum dikerjakan, 7 sedang dikerjakan, 6 selesai.");
  console.log("Reset akan menghapus seluruh program dan data turunannya; akun, survey, dan master wilayah dipertahankan.");
  if (dryRun) return;

  const deleted = await resetPrograms();
  console.log(`Data program lama beserta relasi cascade sudah dihapus (${deleted.programs} program).`);

  for (const [index, record] of reportPrograms.entries()) {
    const result = await programService.create(
      {
        kode: record.kode,
        nama: record.nama,
        namaKegiatan: record.namaKegiatan,
        kategori: record.kategori,
        lokasi: record.lokasi,
        kecamatan: record.kecamatan,
        desaKelurahan: record.desaKelurahan,
        periode: record.periode,
        satuan: record.satuan,
        target: record.target,
        pagu: 0,
        sumber: dataSource,
        catatan: "Data uji laporan. Bukan catatan kegiatan riil.",
      },
      admin.id,
    );
    if (!result.program) throw new Error(`Program uji ${record.kode} gagal dibuat.`);
    const programId = result.program.id;

    await prisma.program.update({
      where: { id: programId },
      data: {
        kecamatanId: record.kecamatanId,
        villageId: record.villageId,
        categoryId: record.categoryId,
        periodId: record.periodId,
      },
    });

    if (record.status === "BELUM_DIKERJAKAN") continue;

    await programService.claim(programId, operatorActor);
    await programService.update(programId, { pagu: record.pagu }, authenticatedOperator);

    const progress = record.status === "SELESAI_DIKERJAKAN"
      ? record.target
      : (record.target * 60) / 100;
    await programActions.addProgress(
      programId,
      {
        tanggal: new Date().toISOString(),
        tahap: "Progres uji laporan",
        nilai: progress,
        satuan: record.satuan,
        keterangan: "Realisasi uji untuk memeriksa ringkasan laporan program.",
        status: "SEDANG_DIKERJAKAN",
      },
      operator.id,
      operator.nama,
    );

    if (record.status === "SELESAI_DIKERJAKAN") {
      await programActions.markComplete(programId, operator.id, operator.nama);
    }
    console.log(`Dibuat ${index + 1}/${seedCount}: ${record.kode}`);
  }

  const summary = await prisma.program.groupBy({
    by: ["status"],
    where: {
      kode: { startsWith: codePrefix },
      deletedAt: null,
    },
    _count: { _all: true },
  });
  const total = summary.reduce((count, row) => count + row._count._all, 0);

  if (total !== seedCount) {
    throw new Error(`Diharapkan ${seedCount} program uji aktif, tetapi hanya ${total} ditemukan.`);
  }

  console.log(`Selesai. ${total}/${seedCount} program uji aktif ditemukan.`);
  for (const status of statuses) {
    const count = summary.find((row) => row.status === status)?._count._all ?? 0;
    const expected = status === "SELESAI_DIKERJAKAN" ? 6 : 7;
    if (count !== expected) {
      throw new Error(`Status ${status} seharusnya ${expected}, tetapi ditemukan ${count}.`);
    }
    console.log(`  ${status}: ${count}`);
  }
  console.log(`Kode data memakai prefix ${codePrefix}`);
}

assertExplicitConfirmation();

main()
  .catch((error: unknown) => {
    console.error("Gagal reset dan mengisi data uji laporan:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
