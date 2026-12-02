import { describe, expect, it } from "vitest";
import { formatUnitSymbol } from "../app/utils/helpers";
import { sanitizeText } from "../modules/programs/input-sanitizer";

describe("meter-length unit formatting", () => {
  it("preserves apostrophes in new text and displays previously escaped units", () => {
    expect(sanitizeText("m'")).toBe("m'");
    expect(formatUnitSymbol("m&#039;")).toBe("m'");
  });
});
