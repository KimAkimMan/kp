import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/http/api-error";
import { parseProgressInput, parseCostInput } from "@/modules/programs/program.action.schema";
import { parseAdviceStatusInput, parseCreateAdviceInput } from "@/modules/advice/advice.schema";
import { parseSurveyInput } from "@/modules/surveys/survey.schema";
import { openapiDocument } from "@/lib/openapi";

describe("domain schemas and OpenAPI", () => {
  it("parses progress and costs", () => {
    expect(parseProgressInput({
      tanggal: "2026-10-20",
      tahap: "Persiapan",
      nilai: 2,
      satuan: "KM",
      keterangan: "Selesai",
      status: "SEDANG_DIKERJAKAN",
    }).nilai).toBe(2);
    expect(parseCostInput({
      tanggal: "2026-10-20",
      uraian: "Material",
      nominal: 500,
    }).nominal).toBe(500);
  });

  it("rejects invalid survey and advice payloads", () => {
    expect(() => parseSurveyInput({ kodeSurvey: "S-1" })).toThrowError(ApiError);
    expect(() => parseCreateAdviceInput({
      idKegiatan: 0,
      pimpinanId: 1,
    })).toThrowError(ApiError);
  });

  it.each(["", "   ", null])("permits an empty recommendation (%j) when completing a survey", (rekomendasi) => {
    expect(parseSurveyInput({ status: "SELESAI_SURVEY", rekomendasi }, true))
      .toEqual({ status: "SELESAI_SURVEY", rekomendasi: "" });
  });

  it("does not clear omitted fields or relax required survey text when accepting a draft update", () => {
    expect(parseSurveyInput({ status: "SELESAI_SURVEY" }, true)).toEqual({ status: "SELESAI_SURVEY" });
    expect(parseSurveyInput({ rekomendasi: "  Perbaiki  " }, true)).toEqual({ rekomendasi: "Perbaiki" });
    expect(() => parseSurveyInput({ rekomendasi: 42 }, true)).toThrowError(ApiError);
    expect(() => parseSurveyInput({ uraianTemuan: "  " }, true)).toThrowError(ApiError);
  });

  it("accepts only persisted advice workflow statuses", () => {
    expect(parseAdviceStatusInput({ status: "SUDAH_DITINDAKLANJUTI" })).toEqual({
      status: "SUDAH_DITINDAKLANJUTI",
    });
    expect(() => parseAdviceStatusInput({ status: "Belum ditindaklanjuti" }))
      .toThrowError(ApiError);
  });

  it("documents every public API group", () => {
    expect(Object.keys(openapiDocument.paths)).toEqual(expect.arrayContaining([
      "/auth/login",
      "/users",
      "/programs/{id}/progress",
      "/surveys/{id}/convert",
      "/advice/{id}",
      "/reports/summary",
    ]));
    expect(openapiDocument.openapi).toBe("3.1.0");
  });
});
