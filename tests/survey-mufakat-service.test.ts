import { beforeEach, describe, expect, it, vi } from "vitest";
const db = vi.hoisted(() => ({
  lock: vi.fn(), findFirst: vi.fn(), update: vi.fn(), updateMany: vi.fn(), findUnique: vi.fn(),
  program: vi.fn(), operator: vi.fn(), assignment: vi.fn(), link: vi.fn(), history: vi.fn(), review: vi.fn(),
  create: vi.fn(), findMany: vi.fn(), count: vi.fn(),
}));
vi.mock("@/lib/prisma", () => {
  const survey = { findFirst: db.findFirst, findMany: db.findMany, count: db.count, update: db.update, updateMany: db.updateMany, findUnique: db.findUnique, create: db.create };
  return { prisma: { fieldSurvey: survey, $transaction: async (run: (tx: unknown) => unknown) => run({
    $queryRawUnsafe: db.lock, fieldSurvey: survey, program: { create: db.program }, user: { findFirst: db.operator },
    programAssignment: { create: db.assignment }, surveyProgramLink: { create: db.link },
    surveyStatusHistory: { create: db.history }, surveyReview: { create: db.review },
  }) } };
});
vi.mock("@/modules/auth/auth.repository", () => ({ publicUserSelect: { id: true, nama: true } }));
import { surveyService } from "@/modules/surveys/survey.service";
import { surveyReviewRepository } from "@/modules/surveys/survey-review.repository";
import { parseSurveyInput, parseSurveyVersion } from "@/modules/surveys/survey.schema";
import { parseConvertSurveyInput } from "@/modules/surveys/survey.convert.schema";
import type { SurveyInput } from "@/modules/surveys/survey.types";
import type { AuthenticatedUser } from "@/modules/auth/auth.types";
import type { Program } from "@/generated/prisma/client";
import { normalizeProgramMutation } from "@/modules/programs/program-mutation.guard";
import { mapApiSurveyToSurvey } from "@/app/utils/api-mappers";
import { getSurveyWorkflow } from "@/app/utils/survey-workflow";

const version = new Date("2026-12-23T00:00:00.000Z");
const source = {
  updatedAt: version, programLinks: [], _count: { photos: 0 },
  id: "s1", kodeSurvey: "SRV-1", tanggal: "2027-01-02", surveyor: "Petugas", surveyorId: 7,
  namaKegiatan: "Drainase", kategori: "Drainase/TPT", kecamatan: "Sumber", desaKelurahan: "Desa Sumber",
  detailLokasi: "Blok A", kondisi: "RUSAK_SEDANG", panjang: 4, lebar: 3, tinggi: 2, luasVolume: 24,
  satuan: "m3", tingkatUrgensi: "SEDANG", uraianTemuan: "Kerusakan", rekomendasi: "Perbaikan",
  programId: null, status: "DIVERIFIKASI", deletedAt: null,
};
const operator = { id: 7, role: "OPERATOR" } as AuthenticatedUser;
const conversion = { kode: "PKP-TEST", satuan: "m3", target: 24 };
beforeEach(() => {
  vi.resetAllMocks();
  db.lock.mockResolvedValue([source]); db.findFirst.mockResolvedValue(source);
  db.program.mockImplementation(async ({ data }) => ({ id: 42, ...data }));
  db.operator.mockResolvedValue({ nama: "Pelaksana" });
  db.update.mockImplementation(async ({ data }) => ({ ...source, ...data }));
  db.updateMany.mockResolvedValue({ count: 1 });
  db.findUnique.mockResolvedValue({ ...source, status: "DIVERIFIKASI" });
});

describe("K03/K04/K07 conversion", () => {
  it.each(["Unit", "Paket"])("does not invent a quantity for an incomplete %s survey", async satuan => {
    db.findFirst.mockResolvedValue({ ...source, satuan, luasVolume: null });
    await expect(surveyService.convertToProgram("s1", { ...conversion, satuan, target: 1 }, 1))
      .rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    expect(db.program).not.toHaveBeenCalled();
  });
  it("uses the verified area, discarding a hidden height and any stale total", async () => {
    db.findFirst.mockResolvedValue({ ...source, satuan: "m²", panjang: 20, lebar: 2 });
    await expect(surveyService.convertToProgram("s1", { ...conversion, satuan: "m2", target: 40 }, 1))
      .resolves.toMatchObject({ satuan: "m2", targetAwal: 40, target: 40, tinggi: null });
  });
  it.each([
    { satuan: "m2", target: 12 },
    { satuan: "m3", target: 30 },
  ])("rejects conversion inconsistent with locked survey unit/baseline %j before writes", async (input) => {
    await expect(surveyService.convertToProgram("s1", { ...conversion, ...input }, 1)).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    for (const write of [db.program, db.update, db.history, db.link, db.assignment]) expect(write).not.toHaveBeenCalled();
  });
  it.each(["panjang", "lebar", "tinggi", "satuan"])("rejects incomplete source %s before creating an immutable baseline", async (field) => {
    db.findFirst.mockResolvedValue({ ...source, [field]: null });
    await expect(surveyService.convertToProgram("s1", conversion, 1)).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    for (const write of [db.program, db.update, db.history, db.link, db.assignment]) expect(write).not.toHaveBeenCalled();
  });
  it("accepts equivalent unit spelling and permits a subsequent ScheduleModal-shaped save", async () => {
    const result = await surveyService.convertToProgram("s1", { ...conversion, satuan: "m³" }, 1);
    expect(result).toMatchObject({ satuan: "m3", targetAwal: 24, target: 24, targetVolume: 24 });
    expect(normalizeProgramMutation({ satuan: source.satuan, panjang: source.panjang, lebarJalan: source.lebar, tinggi: source.tinggi, target: 24, targetVolume: 24, periode: "2029" }, result as Program))
      .toMatchObject({ target: 24, targetVolume: 24, periode: "2029" });
  });
  it("preserves explicit null as unassigned even when the surveyor exists", async () => {
    const parsed = parseConvertSurveyInput({ ...conversion, operatorPengelolaId: null });
    expect(parsed.operatorPengelolaId).toBeNull();
    const result = await surveyService.convertToProgram("s1", parsed, 1);
    expect(result).toMatchObject({ operatorPengelolaId: null, operatorPengelola: null, periode: "" });
    expect(db.operator).not.toHaveBeenCalled(); expect(db.assignment).not.toHaveBeenCalled();
  });
  it("preserves the legacy omitted-operator default while still validating the surveyor", async () => {
    const parsed = parseConvertSurveyInput(conversion);
    expect(parsed.operatorPengelolaId).toBeUndefined();
    const result = await surveyService.convertToProgram("s1", parsed, 1);
    expect(result.operatorPengelolaId).toBe(7);
    expect(db.operator).toHaveBeenCalledWith({ where: { id: 7, role: "OPERATOR", isActive: true, deletedAt: null }, select: { nama: true } });
  });
  it("uses immutable survey category/location/dimensions, accepts a future period and records conversion atomically", async () => {
    const parsed = parseConvertSurveyInput({ ...conversion, operatorPengelolaId: 9, periode: "2029", kategori: "Override", kecamatan: "Override" });
    const result = await surveyService.convertToProgram("s1", parsed, 1);
    expect(result).toMatchObject({ kategori: source.kategori, kecamatan: source.kecamatan,
      desaKelurahan: source.desaKelurahan, detailLokasi: source.detailLokasi,
      lokasi: "Blok A, Desa Sumber, Sumber", panjang: 4, lebarJalan: 3, tinggi: 2, periode: "2029", operatorPengelolaId: 9 });
    expect(db.operator).toHaveBeenCalledWith({ where: { id: 9, role: "OPERATOR", isActive: true, deletedAt: null }, select: { nama: true } });
    expect(db.assignment).toHaveBeenCalledWith({ data: expect.objectContaining({ programId: 42, operatorId: 9, status: "DITERIMA" }) });
    expect(db.update).toHaveBeenCalledWith({ where: { id: "s1" }, data: { status: "DIKONVERSI", programId: 42 } });
    expect(db.link).toHaveBeenCalledWith({ data: { surveyId: "s1", programId: 42, relationType: "CONVERTED_TO_PROGRAM" } });
    expect(db.history).toHaveBeenCalledWith({ data: expect.objectContaining({ fromStatus: "DIVERIFIKASI", toStatus: "DIKONVERSI", changedById: 1 }) });
  });
  it("rejects inactive/deleted/non-operator IDs before any mutation", async () => {
    db.operator.mockResolvedValue(null);
    await expect(surveyService.convertToProgram("s1", { ...conversion, operatorPengelolaId: 9 }, 1)).rejects.toMatchObject({ code: "OPERATOR_NOT_FOUND" });
    for (const write of [db.program, db.update, db.history, db.link, db.assignment]) expect(write).not.toHaveBeenCalled();
  });
  it.each(["DIKONVERSI", "Dikonversi"])("blocks historical %s even without a surviving program relation", async (status) => {
    db.lock.mockResolvedValue([{ ...source, status, programId: null }]);
    db.findFirst.mockResolvedValue({ ...source, status: "DIKONVERSI", programId: null });
    await expect(surveyService.convertToProgram("s1", conversion, 1)).rejects.toMatchObject({ code: "SURVEY_ALREADY_CONVERTED" });
    expect(db.program).not.toHaveBeenCalled();
  });
  it("preserves ambiguous legacy programId and reports a distinct resolution requirement", async () => {
    db.findFirst.mockResolvedValue({ ...source, programId: 8 });
    await expect(surveyService.convertToProgram("s1", conversion, 1)).rejects.toMatchObject({ code: "SURVEY_LEGACY_PROGRAM_LINK" });
    expect(db.update).not.toHaveBeenCalled(); expect(db.program).not.toHaveBeenCalled();
  });
  it.each(["DRAFT", "PERLU_REVISI", "SELESAI_SURVEY", "MENUNGGU_VERIFIKASI"])("cannot convert %s before approval", async (status) => {
    db.lock.mockResolvedValue([{ ...source, status }]); db.findFirst.mockResolvedValue({ ...source, status });
    await expect(surveyService.convertToProgram("s1", conversion, 1)).rejects.toMatchObject({ code: "SURVEY_NOT_VERIFIED" });
    expect(db.program).not.toHaveBeenCalled();
  });
  it.each([0, -1, 1.5, "7", "", NaN])("rejects malformed operator ID %s", (operatorPengelolaId) => {
    expect(() => parseConvertSurveyInput({ ...conversion, operatorPengelolaId })).toThrow();
  });
});

describe("operator draft submission", () => {
  it("keeps a partial draft but rejects a reviewable submission without measurements", async () => {
    const partial = parseSurveyInput({ ...source, status: "DRAFT", panjang: null, lebar: null, tinggi: null, luasVolume: null });
    db.create.mockImplementation(async ({ data }) => ({ ...data, updatedAt: version, deletedAt: null }));
    expect(() => surveyService.create({ ...partial, status: "SELESAI_SURVEY" }, operator))
      .toThrow(/Lengkapi satuan/);
    expect(db.create).not.toHaveBeenCalled();
    await expect(surveyService.create(partial, operator)).resolves.toMatchObject({ status: "DRAFT" });
  });
  it("completes the same draft with an empty optional recommendation and makes it reviewable by Admin", async () => {
    db.create.mockImplementation(async ({ data }) => ({ ...data, updatedAt: version, deletedAt: null }));
    const draft = await surveyService.create(parseSurveyInput({
      ...source, status: "DRAFT", rekomendasi: "", tinggi: null, luasVolume: null,
    }), operator);
    expect(draft.submittedAt).toBeNull();
    expect(getSurveyWorkflow(mapApiSurveyToSurvey(draft)).canVerify).toBe(false);
    db.findFirst.mockResolvedValue(draft);
    db.lock.mockResolvedValue([{ ...draft, status: "Draft" }]);
    db.update.mockImplementation(async ({ data }) => ({ ...draft, ...data }));
    const saved = await surveyService.update(draft.id, parseSurveyInput({
      status: "SELESAI_SURVEY", rekomendasi: "", tinggi: 2, luasVolume: 24,
    }, true), operator);
    expect(db.create).toHaveBeenCalledOnce();
    expect(db.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: draft.id } }));
    expect(db.history).toHaveBeenCalledExactlyOnceWith({ data: expect.objectContaining({
      surveyId: draft.id, fromStatus: "DRAFT", toStatus: "SELESAI_SURVEY", changedById: operator.id,
    }) });
    expect(saved.submittedAt).toBeInstanceOf(Date);
    db.findMany.mockResolvedValue([saved]);
    db.count.mockResolvedValue(1);
    const result = await surveyService.list({}, { id: 1, role: "ADMIN" } as AuthenticatedUser);
    expect(db.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { deletedAt: null }, orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    }));
    const [survey] = result.items.map(mapApiSurveyToSurvey);
    expect(survey).toMatchObject({ id: draft.id, kodeSurvey: draft.kodeSurvey, status: "Data Lengkap", luasVolume: 24 });
    expect(getSurveyWorkflow(survey).canVerify).toBe(true);
  });

  it.each(["SELESAI_SURVEY", "MENUNGGU_VERIFIKASI"])("dates a new %s submission only once", async (status) => {
    db.create.mockImplementation(async ({ data }) => ({ ...data, updatedAt: version }));
    const submitted = await surveyService.create(parseSurveyInput({ ...source, status }), operator);
    expect(submitted.submittedAt).toBeInstanceOf(Date);
    db.findFirst.mockResolvedValue(submitted);
    db.lock.mockResolvedValue([{ ...submitted, deletedAt: null }]);
    await surveyService.update(submitted.id, parseSurveyInput({ status, uraianTemuan: "Tambahan" }, true), operator);
    expect(db.update.mock.calls[0][0].data).not.toHaveProperty("submittedAt");
    expect(db.history).not.toHaveBeenCalled();
  });
});

describe("A24 locked update", () => {
  beforeEach(() => db.findFirst.mockResolvedValue({ ...source, status: "SELESAI_SURVEY" }));
  it.each(["DIVERIFIKASI", "DIKONVERSI", "Diverifikasi", "Dikonversi"])("rechecks %s after a concurrent decision", async (status) => {
    db.lock.mockResolvedValue([{ ...source, status }]);
    await expect(surveyService.update("s1", { tinggi: 8, status: "DRAFT" }, operator)).rejects.toMatchObject({ code: "SURVEY_LOCKED" });
    expect(db.update).not.toHaveBeenCalled(); expect(db.history).not.toHaveBeenCalled();
  });
  it("rechecks the current owner after locking", async () => {
    db.lock.mockResolvedValue([{ ...source, status: "DRAFT", surveyorId: 99 }]);
    await expect(surveyService.update("s1", { tinggi: 8 }, operator)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(db.update).not.toHaveBeenCalled();
  });
  it("uses the locked status for resubmission history and preserves height", async () => {
    db.lock.mockResolvedValue([{ ...source, status: "Perlu Revisi" }]);
    const result = await surveyService.update("s1", parseSurveyInput({ status: "MENUNGGU_VERIFIKASI", tinggi: 5 }, true), operator);
    expect(result).toMatchObject({ tinggi: 5, status: "MENUNGGU_VERIFIKASI", submittedAt: expect.any(Date) });
    expect(db.history).toHaveBeenCalledWith({ data: expect.objectContaining({ fromStatus: "PERLU_REVISI", toStatus: "MENUNGGU_VERIFIKASI", changedById: 7 }) });
  });
  it("accepts explicit null for optional survey fields and does not invent photo evidence", async () => {
    db.lock.mockResolvedValue([{ ...source, status: "DRAFT" }]);
    const patch = parseSurveyInput({ koordinat: null, estimasiBiaya: null, tinggi: null, kontakPendamping: null, tipeKonstruksi: null, foto: true }, true);
    await surveyService.update("s1", patch, operator);
    expect(db.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({
      koordinat: null, estimasiBiaya: null, tinggi: null, kontakPendamping: null,
      tipeKonstruksi: null, foto: false,
    }) }));
  });
  it("requires a new quantity when a dimensional draft is submitted using a manual unit", async () => {
    db.lock.mockResolvedValue([{ ...source, status: "DRAFT" }]);
    await expect(surveyService.update("s1", { satuan: "Paket", status: "SELESAI_SURVEY" }, operator))
      .rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });
    expect(db.update).not.toHaveBeenCalled();
  });
});

describe("K05 reserved conversion relation", () => {
  it("blocks new CRUD associations but permits null on creation for legacy clients", () => {
    expect(parseSurveyInput({ ...source, status: "DRAFT", programId: null }).programId).toBeNull();
    for (const partial of [true, false]) expect(() => parseSurveyInput({ ...source, status: "DRAFT", programId: 8 }, partial)).toThrow(/link survey-kegiatan/);
    expect(() => parseSurveyInput({ programId: null }, true)).toThrow();
  });
  it("service cannot bypass reserved programId or inject workflow decisions", async () => {
    expect(() => surveyService.create({ ...source, programId: 8, status: "DRAFT" } as SurveyInput)).toThrow();
    await expect(surveyService.update("s1", { programId: null })).rejects.toThrow();
    for (const status of ["PERLU_REVISI", "DIVERIFIKASI", "DIKONVERSI"] as const) {
      expect(() => surveyService.create({ ...source, status } as SurveyInput)).toThrow();
      await expect(surveyService.update("s1", { status })).rejects.toThrow();
    }
    expect(db.create).not.toHaveBeenCalled(); expect(db.update).not.toHaveBeenCalled();
  });
  it.each(["m'", "m2", "m3"])("round-trips dimensions through create persistence for %s", async (satuan) => {
    const input = parseSurveyInput({ ...source, status: "DRAFT", satuan });
    db.create.mockImplementation(async ({ data }) => ({ ...data, updatedAt: version }));
    const result = await surveyService.create(input);
    expect(result).toMatchObject({ panjang: 4, lebar: 3, tinggi: 2, luasVolume: 24, satuan });
  });
});

describe("K06 one review state machine", () => {
  it("does not allow a legacy submission with missing dimensions to be approved", async () => {
    db.findFirst.mockResolvedValue({ ...source, status: "SELESAI_SURVEY", lebar: null });
    await expect(surveyService.verify("s1", 1, version)).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });
    expect(db.updateMany).not.toHaveBeenCalled();
  });
  it.each([{ programId: 4 }, { programLinks: [{ programId: 4 }] }, { status: "DIKONVERSI" }])(
    "preserves legacy approvals with conversion evidence (%o)", async relation => {
      db.findFirst.mockResolvedValue({ ...source, lebar: null, ...relation });
      await expect(surveyReviewRepository.review("s1", "PERLU_REVISI", "Lengkapi ukuran", 1, version))
        .rejects.toMatchObject({ code: "SURVEY_LOCKED" });
      expect(db.updateMany).not.toHaveBeenCalled();
    });
  it("rejects an Admin decision made from a stale survey version", async () => {
    db.findFirst.mockResolvedValue({ ...source, status: "MENUNGGU_VERIFIKASI", updatedAt: new Date(version.getTime() + 1) });
    await expect(surveyService.verify("s1", 1, version)).rejects.toMatchObject({ code: "SURVEY_CHANGED", status: 409 });
    expect(db.updateMany).not.toHaveBeenCalled();
  });

  it("returns a legacy verified survey with unusable measurements to correction", async () => {
    const legacy = { ...source, status: "DIVERIFIKASI", panjang: null, lebar: null, tinggi: null, luasVolume: null, updatedAt: version, programLinks: [], programId: null };
    db.findFirst.mockResolvedValue(legacy);
    db.findUnique.mockResolvedValue({ ...legacy, status: "PERLU_REVISI", fotoUrl: null, _count: { photos: 0 } });
    await expect(surveyReviewRepository.review("s1", "PERLU_REVISI", "Lengkapi ukuran", 1, version))
      .resolves.toMatchObject({ status: "PERLU_REVISI" });
    expect(db.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ status: "DIVERIFIKASI" }),
      data: expect.objectContaining({ status: "PERLU_REVISI", verifiedById: null, verifiedAt: null }) }));
    expect(db.history).toHaveBeenCalledWith({ data: expect.objectContaining({ fromStatus: "DIVERIFIKASI", toStatus: "PERLU_REVISI", reason: "Lengkapi ukuran" }) });
  });
  it.each(["verify", "review"] as const)("%s mengunci survei sebelum pembacaan pertama dan keputusan", async (action) => {
    db.findFirst.mockResolvedValue({ ...source, status: "SELESAI_SURVEY" });
    if (action === "verify") await surveyService.verify("s1", 1, version);
    else await surveyReviewRepository.review("s1", "PERLU_REVISI", "Perjelas lokasi", 1, version);
    expect(db.lock).toHaveBeenCalledExactlyOnceWith("SELECT id FROM FieldSurvey WHERE id = ? FOR UPDATE", "s1");
    expect(db.lock.mock.invocationCallOrder[0]).toBeLessThan(db.findFirst.mock.invocationCallOrder[0]);
    expect(db.findFirst.mock.invocationCallOrder[0]).toBeLessThan(db.updateMany.mock.invocationCallOrder[0]);
  });
  it.each(["DRAFT", "PERLU_REVISI", "DIVERIFIKASI", "DIKONVERSI"])("review membaca status %s yang berubah saat menunggu lock", async (status) => {
    db.findFirst.mockResolvedValue({ ...source, status: "SELESAI_SURVEY" });
    db.lock.mockImplementation(async () => {
      db.findFirst.mockResolvedValue({ ...source, status });
      return [{ id: "s1" }];
    });
    await expect(surveyService.verify("s1", 1, version)).rejects.toMatchObject({ status: 409 });
    for (const write of [db.updateMany, db.review, db.history]) expect(write).not.toHaveBeenCalled();
  });
  it("review menolak survei yang terhapus saat menunggu lock", async () => {
    db.findFirst.mockResolvedValue({ ...source, status: "SELESAI_SURVEY" });
    db.lock.mockImplementation(async () => {
      db.findFirst.mockResolvedValue(null);
      return [{ id: "s1" }];
    });
    await expect(surveyService.verify("s1", 1, version)).rejects.toMatchObject({ code: "SURVEY_NOT_FOUND", status: 404 });
    for (const write of [db.updateMany, db.review, db.history]) expect(write).not.toHaveBeenCalled();
  });
  it("riwayat keputusan memakai status pengajuan terkini setelah lock", async () => {
    db.findFirst.mockResolvedValue({ ...source, status: "SELESAI_SURVEY" });
    db.lock.mockImplementation(async () => {
      db.findFirst.mockResolvedValue({ ...source, status: "MENUNGGU_VERIFIKASI" });
      return [{ id: "s1" }];
    });
    await surveyReviewRepository.review("s1", "PERLU_REVISI", "Perjelas lokasi", 1, version);
    expect(db.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "s1", status: "MENUNGGU_VERIFIKASI", deletedAt: null } }));
    expect(db.history).toHaveBeenCalledWith({ data: expect.objectContaining({ fromStatus: "MENUNGGU_VERIFIKASI", toStatus: "PERLU_REVISI" }) });
  });
  it.each(["SELESAI_SURVEY", "MENUNGGU_VERIFIKASI"])("applies all decisions to %s with actor and history", async (status) => {
    for (const decision of ["DISETUJUI", "DITOLAK", "PERLU_REVISI"] as const) {
      db.findFirst.mockResolvedValue({ ...source, status });
      await surveyReviewRepository.review("s1", decision, "  Alasan jelas  ", 1, version);
      const toStatus = decision === "DISETUJUI" ? "DIVERIFIKASI" : decision === "DITOLAK" ? "DRAFT" : "PERLU_REVISI";
      expect(db.updateMany).toHaveBeenLastCalledWith({ where: { id: "s1", status, deletedAt: null }, data: expect.objectContaining({ status: toStatus }) });
      expect(db.review).toHaveBeenLastCalledWith({ data: { surveyId: "s1", reviewerId: 1, decision, notes: "Alasan jelas" } });
      expect(db.history).toHaveBeenLastCalledWith({ data: { surveyId: "s1", changedById: 1, fromStatus: status, toStatus, reason: "Alasan jelas" } });
    }
  });
  it.each(["DRAFT", "PERLU_REVISI", "DIVERIFIKASI", "DIKONVERSI"])("verify and review both reject %s", async (status) => {
    db.findFirst.mockResolvedValue({ ...source, status });
    await expect(surveyService.verify("s1", 1, version)).rejects.toThrow();
    await expect(surveyReviewRepository.review("s1", "DISETUJUI", null, 1, version)).rejects.toThrow();
    expect(db.updateMany).not.toHaveBeenCalled();
  });
  it("verify delegates approval and records reviewer/time", async () => {
    db.findFirst.mockResolvedValue({ ...source, status: "SELESAI_SURVEY" });
    await surveyService.verify("s1", 1, version);
    expect(db.updateMany).toHaveBeenCalledWith({ where: { id: "s1", status: "SELESAI_SURVEY", deletedAt: null }, data: { status: "DIVERIFIKASI", verifiedById: 1, verifiedAt: expect.any(Date), updatedAt: expect.any(Date) } });
    expect(db.review).toHaveBeenCalledOnce(); expect(db.history).toHaveBeenCalledOnce();
  });
  it.each(["DITOLAK", "PERLU_REVISI"] as const)("requires a nonblank reason for %s", async (decision) => {
    await expect(surveyReviewRepository.review("s1", decision, " \n ", 1, version)).rejects.toMatchObject({ status: 400 });
    expect(db.updateMany).not.toHaveBeenCalled();
  });
  it("does not write conflicting history if a competing Admin already decided", async () => {
    db.findFirst.mockResolvedValue({ ...source, status: "SELESAI_SURVEY" }); db.updateMany.mockResolvedValue({ count: 0 });
    await expect(surveyService.verify("s1", 1, version)).rejects.toMatchObject({ code: "SURVEY_ALREADY_REVIEWED" });
    expect(db.review).not.toHaveBeenCalled(); expect(db.history).not.toHaveBeenCalled();
  });
  it("lets exactly one of two simultaneous Admin decisions win the conditional transition", async () => {
    let status = "MENUNGGU_VERIFIKASI";
    db.findFirst.mockImplementation(async () => ({ ...source, status }));
    db.updateMany.mockImplementation(async ({ where, data }) => {
      if (where.status !== status) return { count: 0 };
      status = data.status;
      return { count: 1 };
    });
    const outcomes = await Promise.allSettled([
      surveyService.verify("s1", 1, version),
      surveyReviewRepository.review("s1", "DITOLAK", "Data tidak sesuai", 2, version),
    ]);
    expect(outcomes.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(outcomes.filter((result) => result.status === "rejected")).toHaveLength(1);
    expect(db.review).toHaveBeenCalledOnce(); expect(db.history).toHaveBeenCalledOnce();
  });
});

describe("survey date and quantity validation", () => {
  it("requires the exact timestamp from the reviewed response", () => {
    const mapped = mapApiSurveyToSurvey({ ...source, updatedAt: version.toISOString() });
    expect(parseSurveyVersion({ expectedUpdatedAt: mapped.updatedAt })).toEqual(version);
    for (const expectedUpdatedAt of [undefined, "", "2026-02-31T00:00:00.000Z", "2026-10-01"]) {
      expect(() => parseSurveyVersion({ expectedUpdatedAt })).toThrow();
    }
  });
  it.each([undefined, "2026-02-31", "0999-12-31", "2026-2-01"])("rejects invalid calendar date %s", (tanggal) => {
    expect(() => parseSurveyInput({ ...source, status: "DRAFT", tanggal })).toThrow();
  });
  it("accepts a valid leap day and permits an omitted date only for PATCH", () => {
    expect(parseSurveyInput({ ...source, status: "DRAFT", tanggal: "2028-02-29" }).tanggal).toBe("2028-02-29");
    expect(parseSurveyInput({ rekomendasi: "" }, true).rekomendasi).toBe("");
  });
});
