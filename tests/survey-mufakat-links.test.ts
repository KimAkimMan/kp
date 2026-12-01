import { beforeEach, describe, expect, it, vi } from "vitest";
const db = vi.hoisted(() => ({ survey: vi.fn(), program: vi.fn(), link: vi.fn(), create: vi.fn(), remove: vi.fn(), lock: vi.fn() }));
vi.mock("@/lib/prisma", () => {
  const tables = { fieldSurvey: { findFirst: db.survey }, program: { findFirst: db.program },
    surveyProgramLink: { findFirst: db.link, findUnique: db.link, create: db.create, delete: db.remove } };
  return { prisma: { ...tables, $transaction: async (run: (tx: unknown) => unknown) => run({ ...tables, $queryRawUnsafe: db.lock }) } };
});
import { surveyProgramLinkService } from "@/modules/surveys/survey-program-link.service";
import { surveyProgramLinkRepositoryWithSurvey } from "@/modules/surveys/survey-program-link.repository";
import type { AuthenticatedUser } from "@/modules/auth/auth.types";
const operator = { id: 7, role: "OPERATOR" } as AuthenticatedUser;
beforeEach(() => {
  vi.resetAllMocks();
  db.survey.mockResolvedValue({ id: "s1", surveyorId: 7, status: "DRAFT", programId: null });
  db.program.mockResolvedValue({ id: 8, operatorPengelolaId: 7 }); db.lock.mockResolvedValue([{ id: "s1" }]);
  db.link.mockResolvedValue(null); db.create.mockImplementation(async ({ data }) => data);
});
describe("K05 ordinary SurveyProgramLink associations", () => {
  it("creates an ordinary association without approving or converting the survey", async () => {
    const result = await surveyProgramLinkService.create("s1", { programId: 8 }, operator);
    expect(result).toMatchObject({ surveyId: "s1", programId: 8, relationType: "LINKED", linkedById: 7 });
    expect(db.create).toHaveBeenCalledOnce();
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
  it.each(["CONVERTED_TO_PROGRAM", " converted_to_program "])("cannot forge conversion evidence via relation type %s", async (relationType) => {
    await expect(surveyProgramLinkService.create("s1", { programId: 8, relationType }, operator)).rejects.toMatchObject({ code: "SURVEY_PROGRAM_RESERVED" });
    await expect(surveyProgramLinkRepositoryWithSurvey.create("s1", { programId: 8, relationType })).rejects.toMatchObject({ code: "SURVEY_PROGRAM_RESERVED" });
    expect(db.create).not.toHaveBeenCalled();
  });
  it("preserves formal conversion evidence when deleting links", async () => {
    db.link.mockResolvedValue({ id: "l1", relationType: "CONVERTED_TO_PROGRAM" });
    await expect(surveyProgramLinkRepositoryWithSurvey.delete("l1")).rejects.toMatchObject({ code: "SURVEY_LOCKED" });
    expect(db.remove).not.toHaveBeenCalled();
  });
  it("still allows deleting ordinary links", async () => {
    db.link.mockResolvedValue({ id: "l1", relationType: "LINKED" });
    await surveyProgramLinkRepositoryWithSurvey.delete("l1");
    expect(db.remove).toHaveBeenCalledWith({ where: { id: "l1" } });
  });
});