import { prisma } from "@/lib/prisma";
import { ApiError } from "@/lib/http/api-error";

const publicUserSelect = {
  id: true,
  nama: true,
  email: true,
  role: true,
  isActive: true,
  deletedAt: true,
  createdAt: true,
  updatedAt: true,
} as const;

export { publicUserSelect };

export const authRepository = {
  findUserByEmail(email: string) {
    return prisma.user.findFirst({ where: { email, deletedAt: null, isActive: true } });
  },

  findUserById(id: number) {
    return prisma.user.findFirst({ where: { id, deletedAt: null, isActive: true }, select: publicUserSelect });
  },

  createUserSession(input: {
    id: string;
    userId: number;
    tokenHash: string;
    expiresAt: Date;
  }, verifiedPasswordHash: string | null) {
    return prisma.$transaction(async (tx) => {
      // Serialize with every password update. A login which verified an old
      // password before a reset must not create a fresh session after revocation.
      await tx.$queryRawUnsafe("SELECT id FROM `User` WHERE id = ? FOR UPDATE", input.userId);
      const account = await tx.user.findFirst({
        where: { id: input.userId, passwordHash: verifiedPasswordHash, isActive: true, deletedAt: null },
        select: { id: true },
      });
      if (!account) throw new ApiError("INVALID_CREDENTIALS", "Email atau kata sandi tidak sesuai.", 401);
      return tx.session.create({
        data: input,
        include: { user: { select: publicUserSelect } },
      });
    });
  },

  setSessionTokenHash(id: string, tokenHash: string) {
    return prisma.session.update({ where: { id }, data: { tokenHash } });
  },

  findSession(tokenHash: string) {
    return prisma.session.findUnique({
      where: { tokenHash },
      include: { user: { select: publicUserSelect } },
    });
  },

  deleteSession(tokenHash: string) {
    return prisma.session.deleteMany({ where: { tokenHash } });
  },

  deleteExpiredSessions() {
    return prisma.session.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  },

  updateLastLoginAt(userId: number) {
    return prisma.user.update({
      where: { id: userId },
      data: { lastLoginAt: new Date() },
    });
  },

  findUserWithPassword(id: number) {
    return prisma.user.findFirst({ where: { id, deletedAt: null, isActive: true } });
  },

  updateOwnProfile(id: number, input: { nama?: string; email?: string }) {
    return prisma.user.update({ where: { id }, data: input, select: publicUserSelect });
  },

  updatePassword(id: number, passwordHash: string, verifiedPasswordHash: string | null, currentSessionId: string) {
    return prisma.$transaction(async (tx) => {
      await tx.$queryRawUnsafe("SELECT id FROM `User` WHERE id = ? FOR UPDATE", id);
      const account = await tx.user.findFirst({
        where: { id, passwordHash: verifiedPasswordHash, isActive: true, deletedAt: null },
        select: { id: true },
      });
      if (!account) throw new ApiError("INVALID_CREDENTIALS", "Password saat ini sudah tidak berlaku.", 401);
      await tx.user.update({ where: { id }, data: { passwordHash }, select: { id: true } });
      await tx.session.deleteMany({ where: { userId: id, id: { not: currentSessionId } } });
    });
  },

};
