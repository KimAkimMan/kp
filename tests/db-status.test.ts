import { describe, expect, it } from "vitest";
import { fromDbLabel, PROGRAM_STATUS_FROM_DB, SURVEY_STATUS_FROM_DB } from "../lib/db-status";

describe("fromDbLabel", () => {
  it("menerjemahkan label DB survei ke nama enum", () => {
    expect(fromDbLabel(SURVEY_STATUS_FROM_DB, "Selesai Survey")).toBe("SELESAI_SURVEY");
    expect(fromDbLabel(SURVEY_STATUS_FROM_DB, "Diverifikasi")).toBe("DIVERIFIKASI");
  });

  it("menerjemahkan label DB program ke nama enum", () => {
    expect(fromDbLabel(PROGRAM_STATUS_FROM_DB, "Selesai Dikerjakan")).toBe("SELESAI_DIKERJAKAN");
  });

  it("nama enum yang sudah benar dibiarkan", () => {
    expect(fromDbLabel(SURVEY_STATUS_FROM_DB, "SELESAI_SURVEY")).toBe("SELESAI_SURVEY");
  });
});
