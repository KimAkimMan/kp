import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { AuthenticatedUser } from "@/modules/auth/auth.types";

const mocks = vi.hoisted(() => ({
  transaction: vi.fn(), survey: vi.fn(), advice: vi.fn(), replies: vi.fn(),
  reviews: vi.fn(), history: vi.fn(), assignment: vi.fn(), requireUser: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({ prisma: {
  $transaction: mocks.transaction,
  fieldSurvey: { findFirst: mocks.survey },
  adviceRecord: { findUnique: mocks.advice },
  programAssignment: { findUnique: mocks.assignment },
} }));
vi.mock("@/modules/advice/advice-reply.repository", () => ({ adviceReplyRepository: { list: mocks.replies } }));
vi.mock("@/modules/surveys/survey-review.repository", () => ({
  surveyReviewRepository: { list: mocks.reviews }, surveyStatusHistoryRepository: { list: mocks.history },
}));
vi.mock("@/modules/auth/auth.context", () => ({ requireUser: mocks.requireUser, requireRole: vi.fn() }));
vi.mock("@/lib/http/route-handler", () => ({
  handleRoute: async (handler: () => Promise<Response>) => {
    try { return await handler(); } catch (error) {
      const e = error as { status: number; code: string };
      return Response.json({ error: { code: e.code } }, { status: e.status });
    }
  },
}));

import { adviceReplyService } from "@/modules/advice/advice-reply.service";
import { programAssignmentService } from "@/modules/programs/program-assignment.service";
import { surveyService } from "@/modules/surveys/survey.service";
import * as reviewsRoute from "@/app/api/surveys/[id]/reviews/route";
import * as historyRoute from "@/app/api/surveys/[id]/status-history/route";

function user(role: AuthenticatedUser["role"] = "OPERATOR"): AuthenticatedUser {
  return { id: 7, nama: "Penguji", email: "uji@example.com", role,
    sessionId: "fixture-session", createdAt: new Date(0), updatedAt: new Date(0) };
}
const assignment = { id: 2, programId: 1, operatorId: 7, status: "DITERIMA" };
function assignmentTx(owner: number | null = 7, other: { operatorId: number; operator: { nama: string } } | null = null) {
  const tx = {
    $queryRawUnsafe: vi.fn().mockResolvedValue([{ id: 1 }]),
    user: { findFirst: vi.fn().mockImplementation(async ({ where }) => ({ id: where.id, nama: "Admin", role: "ADMIN" })) },
    program: { findFirst: vi.fn().mockResolvedValue({ id: 1, operatorPengelolaId: owner }), update: vi.fn() },
    programAssignment: { findUnique: vi.fn().mockResolvedValue(assignment),
updateMany: vi.fn().mockResolvedValue({ count: 1 }), findUniqueOrThrow: vi.fn().mockResolvedValue(assignment),
      findFirst: vi.fn().mockResolvedValue(other), delete: vi.fn().mockResolvedValue(assignment) },
    auditLog: { create: vi.fn() },
  };
  mocks.transaction.mockImplementation((fn) => fn(tx));
  return tx;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.survey.mockResolvedValue({ id: "survey", surveyorId: 7 });
  mocks.advice.mockResolvedValue({ id: "advice", operatorId: 7, pimpinanId: 8 });
  mocks.replies.mockResolvedValue([]);
  mocks.reviews.mockResolvedValue([]);
  mocks.history.mockResolvedValue([]);
  mocks.assignment.mockResolvedValue(assignment);
  mocks.requireUser.mockResolvedValue(user());
});

describe("A05 child reads follow parent access", () => {
  it("menolak reply list operator lain sebelum mengambil balasan", async () => {
    mocks.advice.mockResolvedValue({ operatorId: 99 });
    await expect(adviceReplyService.list("advice", user())).rejects.toMatchObject({ status: 403 });
    expect(mocks.replies).not.toHaveBeenCalled();
  });
  it("menolak reply list parent tidak ditemukan", async () => {
    mocks.advice.mockResolvedValue(null);
    await expect(adviceReplyService.list("missing", user("ADMIN"))).rejects.toMatchObject({ status: 404 });
    expect(mocks.replies).not.toHaveBeenCalled();
  });
  it.each(["OPERATOR", "ADMIN", "PIMPINAN"] as const)("mempertahankan akses parent %s", async (role) => {
    await expect(adviceReplyService.list("advice", user(role))).resolves.toEqual([]);
    expect(mocks.replies).toHaveBeenCalledWith("advice");
  });
  for (const [name, route] of [["reviews", reviewsRoute], ["status-history", historyRoute]] as const) {
    it.each([403, 404])(`${name} menolak parent dengan status %s sebelum child query`, async (status) => {
      mocks.survey.mockResolvedValue(status === 404 ? null : { surveyorId: 99 });
      const response = await route.GET(new NextRequest(`http://localhost/api/surveys/survey/${name}`), { params: Promise.resolve({ id: "survey" }) });
      expect(response.status).toBe(status);
      expect(mocks.reviews).not.toHaveBeenCalled();
      expect(mocks.history).not.toHaveBeenCalled();
    });
    it.each(["OPERATOR", "ADMIN", "PIMPINAN"] as const)(`${name} mempertahankan akses %s`, async (role) => {
      mocks.requireUser.mockResolvedValue(user(role));
      const response = await route.GET(new NextRequest(`http://localhost/api/surveys/survey/${name}`), { params: Promise.resolve({ id: "survey" }) });
      expect(response.status).toBe(200);
      expect(mocks.history).toHaveBeenCalledWith("survey");
      if (name === "reviews") {
        expect(await response.json()).toMatchObject({ data: { reviews: [], history: [] } });
      } else {
        expect(await response.json()).toMatchObject({ data: [] });
      }
    });
  }
});

describe("A14 assignment delete sync follows release", () => {
  it("mengosongkan owner terakhir dan mencatat admin asli dalam transaksi saat pelepasan", async () => {
    const tx = assignmentTx();
    await programAssignmentService.delete(2, { ...user("ADMIN"), id: 42 }, 1);
    expect(tx.program.update).toHaveBeenCalledWith({ where: { id: 1, deletedAt: null }, data: { operatorPengelolaId: null, operatorPengelola: null } });
    expect(tx.auditLog.create).toHaveBeenCalledWith({ data: {
      userId: 42, action: "RELEASE", entity: "ProgramAssignment", entityId: "2", details: { programId: 1, operatorId: 7, oldOwnerId: 7, newOwnerId: null, reason: "Pelepasan penugasan" },
    } });
    expect(tx.$queryRawUnsafe.mock.invocationCallOrder[0]).toBeLessThan(tx.programAssignment.findUnique.mock.invocationCallOrder[0]);
expect(tx.programAssignment.delete).not.toHaveBeenCalled();
  });
  it.each(["DITUGASKAN", "DITERIMA"])("tidak memindahkan owner ke assignment legacy lain (%s)", async () => {
    const tx = assignmentTx(7, { operatorId: 9, operator: { nama: "Operator Lain" } });
    await programAssignmentService.delete(2, user("ADMIN"), 1);
    expect(tx.programAssignment.findFirst).not.toHaveBeenCalled();
    expect(tx.program.update).toHaveBeenCalledWith({ where: { id: 1, deletedAt: null }, data: { operatorPengelolaId: null, operatorPengelola: null } });
  });
  it("tidak mengubah owner yang berbeda dari assignment terhapus", async () => {
    const tx = assignmentTx(99);
    await programAssignmentService.delete(2, user("ADMIN"), 1);
    expect(tx.program.update).not.toHaveBeenCalled();
    expect(tx.programAssignment.delete).not.toHaveBeenCalled();
  });
  it("menolak mismatch program tanpa mutasi", async () => {
    await expect(programAssignmentService.delete(2, user("ADMIN"), 99)).rejects.toMatchObject({ status: 404 });
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
  it("menolak operator tanpa mutasi", async () => {
    await expect(programAssignmentService.delete(2, user(), 1)).rejects.toMatchObject({ status: 403 });
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
  it("menolak assignment hilang sesudah lock tanpa audit/delete", async () => {
    const tx = assignmentTx();
    tx.programAssignment.findUnique.mockResolvedValue(null);
    await expect(programAssignmentService.delete(2, user("ADMIN"), 1)).rejects.toMatchObject({ status: 404 });
    expect(tx.auditLog.create).not.toHaveBeenCalled();
    expect(tx.programAssignment.delete).not.toHaveBeenCalled();
  });
  it("gagal audit tidak meneruskan hard delete", async () => {
    const tx = assignmentTx();
    tx.auditLog.create.mockRejectedValue(new Error("fixture failure"));
    await expect(programAssignmentService.delete(2, user("ADMIN"), 1)).rejects.toThrow("fixture failure");
    expect(tx.programAssignment.delete).not.toHaveBeenCalled();
  });
});

describe("A26 convert validates chosen and fallback operator", () => {
  const survey = { id: "survey", status: "DIVERIFIKASI", programId: null, surveyorId: 7, estimasiBiaya: 100, satuan: "Unit", luasVolume: 1 };
  const input = { kode: "K-1", periode: "2026", satuan: "Unit", target: 1 };
  function convertTx(operator: { nama: string } | null = { nama: "Operator Sah" }, surveyorId: number | null = 7) {
    const tx = {
      $queryRawUnsafe: vi.fn().mockResolvedValue([{ id: "survey", status: "DIVERIFIKASI", programId: null }]),
      fieldSurvey: { findFirst: vi.fn().mockResolvedValue({ ...survey, surveyorId }), update: vi.fn() },
      user: { findFirst: vi.fn().mockResolvedValue(operator) },
      program: { create: vi.fn().mockResolvedValue({ id: 1 }) },
      programAssignment: { create: vi.fn() }, surveyStatusHistory: { create: vi.fn() }, surveyProgramLink: { create: vi.fn() },
    };
    mocks.transaction.mockImplementation((fn) => fn(tx));
    return tx;
  }
  it.each([
    { role: "ADMIN", isActive: true, deletedAt: null },
    { role: "PIMPINAN", isActive: true, deletedAt: null },
    { role: "OPERATOR", isActive: false, deletedAt: null },
    { role: "OPERATOR", isActive: true, deletedAt: new Date(0) },
  ])("menolak calon operator tidak memenuhi filter: %o", async (candidate) => {
    const tx = convertTx();
    tx.user.findFirst.mockImplementation(async ({ where }) =>
      candidate.role === where.role && candidate.isActive === where.isActive && candidate.deletedAt === where.deletedAt
        ? { nama: "Tidak Sah" } : null);
    await expect(surveyService.convertToProgram("survey", input, 8)).rejects.toMatchObject({ code: "OPERATOR_NOT_FOUND" });
    expect(tx.program.create).not.toHaveBeenCalled();
  });
  it.each([undefined, 99])("menolak target invalid (%s) sebelum semua write", async (operatorPengelolaId) => {
    const tx = convertTx(null);
    await expect(surveyService.convertToProgram("survey", { ...input, operatorPengelolaId }, 8)).rejects.toMatchObject({ code: "OPERATOR_NOT_FOUND", status: 404 });
    expect(tx.user.findFirst).toHaveBeenCalledWith({ where: { id: operatorPengelolaId ?? 7, role: "OPERATOR", isActive: true, deletedAt: null }, select: { nama: true } });
    expect(tx.program.create).not.toHaveBeenCalled();
    expect(tx.fieldSurvey.update).not.toHaveBeenCalled();
    expect(tx.programAssignment.create).not.toHaveBeenCalled();
    expect(tx.surveyStatusHistory.create).not.toHaveBeenCalled();
    expect(tx.surveyProgramLink.create).not.toHaveBeenCalled();
  });
  it.each([undefined, 99])("mempertahankan convert sah (%s), nama dan pagu fallback", async (operatorPengelolaId) => {
    const tx = convertTx();
    await surveyService.convertToProgram("survey", { ...input, operatorPengelolaId }, 8);
    expect(tx.program.create).toHaveBeenCalledWith({ data: expect.objectContaining({ operatorPengelolaId: operatorPengelolaId ?? 7, operatorPengelola: "Operator Sah", pagu: 100 }) });
    expect(tx.programAssignment.create).toHaveBeenCalledWith({ data: expect.objectContaining({ operatorId: operatorPengelolaId ?? 7, assignedById: 8, status: "DITERIMA" }) });
  });
  it("mempertahankan konversi tanpa operator bila fallback juga null", async () => {
    const tx = convertTx(null, null);
    await surveyService.convertToProgram("survey", input, 8);
    expect(tx.user.findFirst).not.toHaveBeenCalled();
    expect(tx.program.create).toHaveBeenCalledWith({ data: expect.objectContaining({ operatorPengelolaId: null, operatorPengelola: null }) });
    expect(tx.programAssignment.create).not.toHaveBeenCalled();
  });
});
