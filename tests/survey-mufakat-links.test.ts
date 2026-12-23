import { beforeEach, describe, expect, it, vi } from "vitest";
const db = vi.hoisted(() => ({ survey: vi.fn(), update: vi.fn(), program: vi.fn(), link: vi.fn(), create: vi.fn(), remove: vi.fn(), lock: vi.fn() }));
vi.mock("@/lib/prisma", () => {
  const tables = { fieldSurvey: { findFirst: db.survey, update: db.update }, program: { findFirst: db.program },
    surveyProgramLink: { findFirst: db.link, findUnique: db.link, findMany: db.link, create: db.create, delete: db.remove } };
  return { prisma: { ...tables, $transaction: async (run: (tx: unknown) => unknown) => run({ ...tables, $queryRawUnsafe: db.lock }) } };
});
import { surveyProgramLinkService } from "@/modules/surveys/survey-program-link.service";
import { surveyProgramLinkRepositoryWithSurvey } from "@/modules/surveys/survey-program-link.repository";
import type { AuthenticatedUser } from "@/modules/auth/auth.types";
const operator = { id: 7, role: "OPERATOR" } as AuthenticatedUser;
const updatedAt = new Date("2026-12-23T00:00:00.000Z");
beforeEach(() => {
  vi.resetAllMocks();
  db.survey.mockResolvedValue({ id: "s1", surveyorId: 7, status: "DRAFT", programId: null, updatedAt });
  db.program.mockResolvedValue({ id: 8, operatorPengelolaId: 7 }); db.lock.mockResolvedValue([{ id: "s1" }]);
  db.link.mockResolvedValue(null); db.create.mockImplementation(async ({ data }) => data);
});
describe("K05 ordinary SurveyProgramLink associations", () => {
  it("rejects the former survey owner after waiting for the survey lock", async () => {
    db.lock.mockImplementation(async () => {
      db.survey.mockResolvedValue({ id: "s1", surveyorId: 99 });
      return [{ id: "s1" }];
    });
    await expect(surveyProgramLinkService.create("s1", { programId: 8 }, operator)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(db.create).not.toHaveBeenCalled();
  });
  it("creates an ordinary association without approving or converting the survey", async () => {
    const result = await surveyProgramLinkService.create("s1", { programId: 8 }, operator);
    expect(result).toMatchObject({ surveyId: "s1", programId: 8, relationType: "LINKED", linkedById: 7 });
    expect(db.update.mock.calls[0][0].data.updatedAt.getTime()).toBeGreaterThan(updatedAt.getTime());
    expect(db.create).toHaveBeenCalledOnce();
  });
  it("rejects the former program owner after waiting for the program lock", async () => {
    db.lock.mockImplementation(async (sql: string) => {
      if (sql.includes("FROM Program")) db.program.mockResolvedValue({ id: 8, operatorPengelolaId: 99 });
      return [{ id: "s1" }];
    });
    await expect(surveyProgramLinkService.create("s1", { programId: 8 }, operator)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(db.create).not.toHaveBeenCalled();
  });
  it("locks survey then program before starting transaction snapshot reads", async () => {
    await surveyProgramLinkService.create("s1", { programId: 8 }, operator);
    expect(db.lock.mock.calls).toEqual([
      ["SELECT id FROM FieldSurvey WHERE id = ? FOR UPDATE", "s1"],
      ["SELECT id FROM Program WHERE id = ? FOR UPDATE", 8],
    ]);
    const lastLock = db.lock.mock.invocationCallOrder[1];
    expect(lastLock).toBeLessThan(db.survey.mock.invocationCallOrder[1]);
    expect(lastLock).toBeLessThan(db.program.mock.invocationCallOrder[1]);
    expect(db.program.mock.invocationCallOrder[1]).toBeLessThan(db.create.mock.invocationCallOrder[0]);
  });
  it("still lets Admin associate surveys and programs owned by others", async () => {
    db.survey.mockResolvedValue({ id: "s1", surveyorId: 99, updatedAt });
    db.program.mockResolvedValue({ id: 8, operatorPengelolaId: 99 });
    await surveyProgramLinkService.create("s1", { programId: 8 }, { ...operator, role: "ADMIN" });
    expect(db.create).toHaveBeenCalledOnce();
  });
  it("rejects a target deleted while the request waits for locks", async () => {
    db.lock.mockImplementation(async () => {
      db.program.mockResolvedValue(null);
      return [{ id: "s1" }];
    });
    await expect(surveyProgramLinkService.create("s1", { programId: 8 }, operator)).rejects.toMatchObject({ code: "PROGRAM_NOT_FOUND" });
    expect(db.create).not.toHaveBeenCalled();
  });
  it("checks access to the target activity as well as survey", async () => {
    db.program.mockResolvedValue({ id: 8, operatorPengelolaId: 99 });
    await expect(surveyProgramLinkService.create("s1", { programId: 8 }, operator)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(db.create).not.toHaveBeenCalled();
  });
  it("does not link another operator's survey", async () => {
    db.survey.mockResolvedValue({ id: "s1", surveyorId: 99 });
    await expect(surveyProgramLinkService.create("s1", { programId: 8 }, operator)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(db.create).not.toHaveBeenCalled();
  });
  it("rechecks survey existence/deletion in the transaction", async () => {
    db.survey.mockResolvedValueOnce({ id: "s1", surveyorId: 7 }).mockResolvedValueOnce(null);
    await expect(surveyProgramLinkService.create("s1", { programId: 8 }, operator)).rejects.toMatchObject({ code: "SURVEY_NOT_FOUND" });
    expect(db.create).not.toHaveBeenCalled();
  });
  it("rechecks survey ownership under lock before listing links", async () => {
    db.lock.mockResolvedValue([{ id: "s1" }]);
    db.survey.mockResolvedValueOnce({ id: "s1", surveyorId: 7 }).mockResolvedValueOnce({ id: "s1", surveyorId: 99 });
    await expect(surveyProgramLinkService.list("s1", operator)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(db.link).not.toHaveBeenCalled();
  });
  it.each(["CONVERTED_TO_PROGRAM", " converted_to_program "])("cannot forge conversion evidence via relation type %s", async (relationType) => {
    await expect(surveyProgramLinkService.create("s1", { programId: 8, relationType }, operator)).rejects.toMatchObject({ code: "SURVEY_PROGRAM_RESERVED" });
    await expect(surveyProgramLinkRepositoryWithSurvey.create("s1", { programId: 8, relationType }, operator)).rejects.toMatchObject({ code: "SURVEY_PROGRAM_RESERVED" });
    expect(db.create).not.toHaveBeenCalled();
  });
  it("preserves formal conversion evidence when deleting links", async () => {
    db.link.mockResolvedValue({ id: "l1", relationType: "CONVERTED_TO_PROGRAM" });
    await expect(surveyProgramLinkRepositoryWithSurvey.delete("l1")).rejects.toMatchObject({ code: "SURVEY_LOCKED" });
    expect(db.remove).not.toHaveBeenCalled();
  });
  it("rechecks conversion evidence after taking the shared survey lock for delete", async () => {
    db.link.mockResolvedValue({ id: "l1", surveyId: "s1", relationType: "LINKED" });
    db.lock.mockImplementation(async () => {
      db.link.mockResolvedValue({ id: "l1", surveyId: "s1", relationType: "CONVERTED_TO_PROGRAM" });
      return [{ id: "s1" }];
    });
    await expect(surveyProgramLinkRepositoryWithSurvey.delete("l1")).rejects.toMatchObject({ code: "SURVEY_LOCKED" });
    expect(db.remove).not.toHaveBeenCalled();
  });
  it("still allows deleting ordinary links", async () => {
    db.link.mockResolvedValue({ id: "l1", surveyId: "s1", relationType: "LINKED" });
    await surveyProgramLinkRepositoryWithSurvey.delete("l1");
    expect(db.lock).toHaveBeenCalledWith("SELECT id FROM FieldSurvey WHERE id = ? FOR UPDATE", "s1");
    expect(db.lock.mock.invocationCallOrder[0]).toBeLessThan(db.link.mock.invocationCallOrder[1]);
    expect(db.remove).toHaveBeenCalledWith({ where: { id: "l1" } });
    expect(db.update.mock.calls[0][0].data.updatedAt.getTime()).toBeGreaterThan(updatedAt.getTime());
  });
  it("returns not found when a link disappears while delete waits", async () => {
    db.link.mockResolvedValueOnce({ id: "l1", surveyId: "s1", relationType: "LINKED" }).mockResolvedValueOnce(null);
    await expect(surveyProgramLinkRepositoryWithSurvey.delete("l1")).rejects.toMatchObject({ code: "LINK_NOT_FOUND" });
    expect(db.remove).not.toHaveBeenCalled();
  });
  it("keeps delete Admin-only", async () => {
    await expect(surveyProgramLinkService.delete("l1", operator)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(db.remove).not.toHaveBeenCalled();
  });
});
