import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { AuthenticatedUser } from "@/modules/auth/auth.types";
import { ApiError } from "@/lib/http/api-error";

const m = vi.hoisted(() => ({ advice: vi.fn(), replies: vi.fn(), user: vi.fn(), release: vi.fn(), programs: vi.fn(), links: vi.fn(), surveys: vi.fn(), photos: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: {
  adviceRecord: { findUnique: m.advice }, program: { findMany: m.programs },
  surveyProgramLink: { findMany: m.links }, fieldSurvey: { findMany: m.surveys }, surveyPhoto: { findMany: m.photos },
} }));
vi.mock("@/modules/advice/advice-reply.repository", () => ({ adviceReplyRepository: { list: m.replies } }));
vi.mock("@/modules/programs/program-assignment.service", () => ({ programAssignmentService: { release: m.release } }));
vi.mock("@/modules/auth/auth.context", () => ({ requireUser: m.user, requireRole: m.user }));
vi.mock("@/modules/auth/rate-limit", () => ({ operationRateLimiter: { check: async () => ({ allowed: true }) } }));
vi.mock("@/lib/http/route-handler", () => ({ handleRoute: async (fn: () => Promise<Response>) => {
  try { return await fn(); } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return Response.json({ error: { code: error.code } }, { status: error.status });
  }
} }));
import { adviceReplyService } from "@/modules/advice/advice-reply.service";
import { PATCH as release } from "@/app/api/programs/[id]/assignments/[assignmentId]/route";
import { programRepository } from "@/modules/programs/program.repository";

function user(role: AuthenticatedUser["role"] = "OPERATOR"): AuthenticatedUser {
  return { id: 7, role, nama: "Fixture", email: "fixture@example.com", sessionId: "fixture", createdAt: new Date(0), updatedAt: new Date(0) };
}
beforeEach(() => {
  vi.resetAllMocks();
  m.advice.mockResolvedValue({ id: "advice", operatorId: 7 });
  m.replies.mockResolvedValue([]);
  m.user.mockResolvedValue(user("PIMPINAN"));
  m.programs.mockResolvedValue([{ id: 1, kode: "P", nama: "Program", kategori: "K", lokasi: "L", status: "SEDANG_DIKERJAKAN" }]);
  m.links.mockResolvedValue([{ surveyId: "valid", programId: 1 }, { surveyId: "draft", programId: 1 }, { surveyId: "deleted", programId: 1 }]);
  m.photos.mockResolvedValue([]);
});

describe("A05 advice replies follow unchanged parent policy", () => {
  it("denies another operator before querying replies", async () => {
    m.advice.mockResolvedValue({ operatorId: 99 });
    await expect(adviceReplyService.list("advice", user())).rejects.toMatchObject({ status: 403 });
    expect(m.replies).not.toHaveBeenCalled();
  });
  it("denies missing parent before querying replies", async () => {
    m.advice.mockResolvedValue(null);
    await expect(adviceReplyService.list("missing", user("ADMIN"))).rejects.toMatchObject({ status: 404 });
    expect(m.replies).not.toHaveBeenCalled();
  });
  it.each(["ADMIN", "OPERATOR", "PIMPINAN"] as const)("preserves authorized %s reads", async (role) => {
    await expect(adviceReplyService.list("advice", user(role))).resolves.toEqual([]);
    expect(m.advice.mock.invocationCallOrder[0]).toBeLessThan(m.replies.mock.invocationCallOrder[0]);
  });
});

describe("A06 no Pimpinan admin-release bypass", () => {
  it("rejects Pimpinan without calling release service", async () => {
    const req = new NextRequest("http://localhost/api/programs/1/assignments/2", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "release" }) });
    const result = await release(req, { params: Promise.resolve({ id: "1", assignmentId: "2" }) });
    expect(result.status).toBe(403);
    expect(m.release).not.toHaveBeenCalled();
  });
});

describe("A08 linked survey publication predicates", () => {
  it("applies the same nondeleted eligible-status predicate to direct and linked surveys", async () => {
    m.surveys.mockResolvedValueOnce([{ id: "direct", programId: 1 }]).mockResolvedValueOnce([{ id: "valid" }]);
    await programRepository.findDocumentationPhotos();
    const predicate = { deletedAt: null, status: { in: ["SELESAI_SURVEY", "DIVERIFIKASI", "DIKONVERSI"] } };
    expect(m.surveys).toHaveBeenNthCalledWith(1, expect.objectContaining({ where: expect.objectContaining(predicate) }));
    expect(m.surveys).toHaveBeenNthCalledWith(2, expect.objectContaining({ where: expect.objectContaining(predicate) }));
    expect(m.photos).toHaveBeenCalledWith(expect.objectContaining({ where: { surveyId: { in: ["valid", "direct"] } } }));
  });
  it("never queries photo rows when every linked survey fails eligibility", async () => {
    m.surveys.mockResolvedValue([]);
    await expect(programRepository.findDocumentationPhotos()).resolves.toEqual([]);
    expect(m.photos).not.toHaveBeenCalled();
  });
});
