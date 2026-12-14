import { prisma } from "@/lib/prisma";
import { UserRole, type Prisma } from "@/generated/prisma/client";
import { ApiError } from "@/lib/http/api-error";
import type { CreateUserInput, UpdateUserInput } from "./user.types";

const roleMap: Record<CreateUserInput["role"], UserRole> = {
  Admin: UserRole.ADMIN,
  Operator: UserRole.OPERATOR,
  Pimpinan: UserRole.PIMPINAN,
};

async function assertNotLastActiveAdmin(tx: Prisma.TransactionClient, id: number) {
  // Enum database memakai label Admin (@map), bukan nama enum Prisma ADMIN.
  // Demotion dan penghapusan memakai lock sama agar Admin terakhir tetap ada.
  const admins = await tx.$queryRawUnsafe<Array<{ id: number }>>(
    "SELECT id FROM `User` WHERE role = ? AND isActive = true AND deletedAt IS NULL ORDER BY id FOR UPDATE",
    "Admin",
  );
  if (admins.some((admin) => admin.id === id) && admins.length <= 1) {
    throw new ApiError("FORBIDDEN", "Tidak dapat menghapus atau mengubah role Admin aktif terakhir.", 403);
  }
}

export type UserListFilters = {
  search?: string;
  role?: "Admin" | "Operator" | "Pimpinan";
  pagination?: { skip: number; pageSize: number };
};

export const userRepository = {
  async findMany(filters: UserListFilters = {}) {
    const where: Record<string, unknown> = { deletedAt: null };
    if (filters.role !== undefined) {
      where.role =
        filters.role === "Admin" ? "ADMIN" :
        filters.role === "Operator" ? "OPERATOR" : "PIMPINAN";
    }
    if (filters.search !== undefined) {
      const search = filters.search;
      where.AND = [
        {
          OR: [
            { nama: { contains: search } },
            { email: { contains: search } },
          ],
        },
      ];
    }
    const [items, total] = await Promise.all([
      prisma.user.findMany({
        where,
        select: {
          id: true,
          nama: true,
          email: true,
          role: true,
          isActive: true,
          createdAt: true,
          updatedAt: true,
        },
        orderBy: { createdAt: "desc" },
        ...(filters.pagination === undefined
          ? {}
          : { skip: filters.pagination.skip, take: filters.pagination.pageSize }),
      }),
      prisma.user.count({ where }),
    ]);
    return { items, total };
  },

  findByEmail(email: string) {
    return prisma.user.findFirst({ where: { email, deletedAt: null } });
  },

  create(input: CreateUserInput) {
    return prisma.user.create({
      data: {
        nama: input.nama,
        email: input.email,
        role: roleMap[input.role],
        passwordHash: input.password,
      },
      select: {
        id: true,
        nama: true,
        email: true,
        role: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  },

  findById(id: number) {
    return prisma.user.findFirst({
      where: { id, deletedAt: null },
      select: {
        id: true,
        nama: true,
        email: true,
        role: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  },

  async update(id: number, input: UpdateUserInput) {
    return prisma.$transaction(async (tx) => {
      if (input.role !== undefined && input.role !== "Admin") {
        await assertNotLastActiveAdmin(tx, id);
      }
      if (input.role !== undefined && input.role !== "Operator") await assertNoActivePrograms(tx, id);
      const user = await tx.user.update({
        where: { id },
        data: {
          ...(input.nama === undefined ? {} : { nama: input.nama }),
          ...(input.email === undefined ? {} : { email: input.email }),
          ...(input.role === undefined ? {} : { role: roleMap[input.role] }),
          ...(input.password === undefined ? {} : { passwordHash: input.password }),
        },
        select: {
          id: true,
          nama: true,
          email: true,
          role: true,
          createdAt: true,
          updatedAt: true,
        },
      });
      // Pertahankan A04: reset password mencabut sesi dalam transaksi yang sama.
      if (input.password !== undefined) {
        await tx.session.deleteMany({ where: { userId: id } });
      }
      return user;
    });
  },

  delete(id: number) {
    return prisma.$transaction(async (tx) => {
      await assertNotLastActiveAdmin(tx, id);
      await assertNoActivePrograms(tx, id);
      return tx.user.update({
        where: { id },
        data: { deletedAt: new Date(), isActive: false },
        select: { id: true, deletedAt: true },
      });
    });
  },

  async countAdmins() {
    return prisma.user.count({
      where: { role: UserRole.ADMIN, deletedAt: null, isActive: true },
    });
  },
};

async function assertNoActivePrograms(tx: Prisma.TransactionClient, id: number) {
  // Serialize with the operator check performed by assignment writers.
  await tx.$queryRawUnsafe("SELECT id FROM `User` WHERE id = ? FOR UPDATE", id);
  const owned = await tx.program.findFirst({
    where: { operatorPengelolaId: id, deletedAt: null, status: { not: "SELESAI_DIKERJAKAN" } },
    select: { nama: true },
  });
  if (owned) {
    throw new ApiError("ACTIVE_PROGRAM_OWNER", `Alihkan atau lepaskan penugasan kegiatan “${owned.nama}” terlebih dahulu.`, 409);
  }
}
