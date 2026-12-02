import { describe, expect, it } from "vitest";
import { mapApiSurveyToSurvey } from "@/app/utils/api-mappers";

describe("operator survey reopen", () => {
  it("preserves the ISO survey date for the date input instead of replacing it on resubmit", () => {
    expect(mapApiSurveyToSurvey({ id: "s-1", tanggal: "2028-04-03T00:00:00.000Z" }).tanggal).toBe("2028-04-03");
  });
});
