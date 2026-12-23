import "dotenv/config";
import { prisma } from "@/lib/prisma";
import { UserRole } from "@/generated/prisma/client";
import type { AuthenticatedUser } from "@/modules/auth/auth.types";
import { programActions } from "@/modules/programs/program.actions";
import { programService } from "@/modules/programs/program.service";

const codePrefix = "DEMO-LAP-2026-";
const demoSource = "Data dummy laporan DEMO-LAP-2026";
const targetProgressPercent = 60;

const statuses = [
  "BELUM_DIKERJAKAN",
  "SEDANG_DIKERJAKAN",
  "SELESAI_DIKERJAKAN",
] as const;

type DemoStatus = (typeof statuses)[number];

function statusForIndex(index: number): DemoStatus {
  if (index < 7) return "BELUM_DIKERJAKAN";
  if (index < 14) return "SEDANG_DIKERJAKAN";
  return "SELESAI_DIKERJAKAN";
}

function assertExplicitConfirmation() {
  if (process.env.SEED_REPORT_DEMO !== "true" || !process.argv.includes("--confirm")) {
    throw new Error(
      "Dibatalkan. Jalankan dengan SEED_REPORT_DEMO=true dan argumen --confirm setelah memastikan DATABASE_* menunjuk ke database yang benar.",
    );
  }
}

async function main() {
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

  const operatorActor = {
    id: operator.id,
    nama: operator.nama,
    role: UserRole.OPERATOR,
  } as const;
  const authenticatedOperator: AuthenticatedUser = {
    ...operator,
    role: UserRole.OPERATOR,
    sessionId: "report-demo-seed",
  };

  const demoPrograms = Array.from({ length: 20 }, (_, index) => {
    const number = index + 1;
    const suffix = String(number).padStart(2, "0");
    const category = ["Jalan", "Drainase", "TPT", "Sanitasi"][index % 4];
    const target = 80 + (index % 5) * 20;

    return {
      kode: `${codePrefix}${String(number).padStart(3, "0")}`,
      nama: `DATA DUMMY - ${category} lingkungan ${suffix}`,
      namaKegiatan: `Pemeriksaan laporan program dummy ${suffix}`,
      kategori: category,
      lokasi: `DATA DUMMY - Desa ${suffix}, Kecamatan ${String((index % 5) + 1).padStart(2, "0")}`,
      kecamatan: `DATA DUMMY - Kecamatan ${String((index % 5) + 1).padStart(2, "0")}`,
      desaKelurahan: `DATA DUMMY - Desa ${suffix}`,
      periode: "2026",
      satuan: "meter",
      target,
      status: statusForIndex(index),
      pagu: 50_000_000 + number * 1_000_000,
    };
  });

  const existingPrograms = await prisma.program.findMany({
    where: { kode: { in: demoPrograms.map((program) => program.kode) } },
  });
  const programsByCode = new Map(existingPrograms.map((program) => [program.kode, program]));

  for (const existing of existingPrograms) {
    if (existing.deletedAt) {
      throw new Error(`Kode dummy ${existing.kode} sudah ada tetapi terhapus. Tidak ada perubahan yang dilakukan.`);
    }
    if (existing.sumber !== demoSource || !existing.nama.startsWith("DATA DUMMY - ")) {
      throw new Error(`Kode ${existing.kode} sudah dipakai data lain. Tidak ada perubahan yang dilakukan.`);
    }
  }

  console.log("Menyiapkan 20 program dummy: 7 belum, 7 sedang, 6 selesai.");

  for (const demo of demoPrograms) {
    let program = programsByCode.get(demo.kode);

    if (!program) {
      const result = await programService.create(
        {
          kode: demo.kode,
          nama: demo.nama,
          namaKegiatan: demo.namaKegiatan,
          kategori: demo.kategori,
          lokasi: demo.lokasi,
          kecamatan: demo.kecamatan,
          desaKelurahan: demo.desaKelurahan,
          periode: demo.periode,
          satuan: demo.satuan,
          target: demo.target,
          pagu: 0,
          sumber: demoSource,
          catatan: "Data dummy untuk pemeriksaan laporan; bukan data kegiatan nyata.",
        },
        admin.id,
      );
      if (!result.program) throw new Error(`Program dummy ${demo.kode} tidak berhasil dibuat.`);
      program = await prisma.program.findUniqueOrThrow({
        where: { id: result.program.id },
      });
      programsByCode.set(program.kode, program);
    }

    if (demo.status === "BELUM_DIKERJAKAN") {
      if (program.status !== "BELUM_DIKERJAKAN" || program.operatorPengelolaId !== null) {
        throw new Error(`Program dummy ${demo.kode} tidak lagi berstatus awal. Periksa datanya secara manual.`);
      }
      continue;
    }

    if (program.status === "SELESAI_DIKERJAKAN" && demo.status !== "SELESAI_DIKERJAKAN") {
      throw new Error(`Status program dummy ${demo.kode} tidak cocok dengan dataset yang diharapkan.`);
    }
    if (
      program.operatorPengelolaId !== null &&
      program.operatorPengelolaId !== operator.id
    ) {
      throw new Error(`Program dummy ${demo.kode} ditangani operator lain; tidak akan dialihkan.`);
    }
    if (program.operatorPengelolaId === null) {
      if (program.status === "SELESAI_DIKERJAKAN") {
        throw new Error(`Program dummy ${demo.kode} selesai tanpa operator. Periksa datanya secara manual.`);
      }
      await programService.claim(program.id, operatorActor);
      program = await prisma.program.findUniqueOrThrow({ where: { id: program.id } });
    }

    if (Number(program.pagu) === 0) {
      await programService.update(program.id, { pagu: demo.pagu }, authenticatedOperator);
      program = await prisma.program.findUniqueOrThrow({ where: { id: program.id } });
    } else if (Number(program.pagu) !== demo.pagu) {
      throw new Error(`Pagu program dummy ${demo.kode} berbeda dari nilai seed; tidak ditimpa.`);
    }

    if (demo.status === "SELESAI_DIKERJAKAN" && program.status !== "SELESAI_DIKERJAKAN") {
      const remaining = demo.target - Number(program.realisasi);
      if (remaining > 0) {
        await programActions.addProgress(
          program.id,
          {
            tanggal: new Date().toISOString(),
            tahap: "Progres dummy untuk laporan",
            nilai: remaining,
            satuan: demo.satuan,
            keterangan: "Realisasi dummy mencapai target untuk menguji laporan program selesai.",
            status: "SEDANG_DIKERJAKAN",
          },
          operator.id,
          operator.nama,
        );
      }
      await programActions.markComplete(program.id, operator.id, operator.nama);
    } else if (demo.status === "SEDANG_DIKERJAKAN" && Number(program.realisasi) === 0) {
      await programActions.addProgress(
        program.id,
        {
          tanggal: new Date().toISOString(),
          tahap: "Progres dummy untuk laporan",
          nilai: (demo.target * targetProgressPercent) / 100,
          satuan: demo.satuan,
          keterangan: "Realisasi dummy untuk menguji laporan program sedang dikerjakan.",
          status: "SEDANG_DIKERJAKAN",
        },
        operator.id,
        operator.nama,
      );
    }
  }

  const summary = await prisma.program.groupBy({
    by: ["status"],
    where: {
      kode: { in: demoPrograms.map((program) => program.kode) },
      deletedAt: null,
    },
    _count: { _all: true },
  });
  const total = summary.reduce((count, row) => count + row._count._all, 0);

  if (total !== 20) {
    throw new Error(`Diharapkan 20 program dummy aktif, tetapi hanya ${total} ditemukan.`);
  }

  console.log(`Selesai. ${total}/20 program dummy aktif ditemukan.`);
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
    console.error("Gagal menyiapkan data dummy laporan:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
