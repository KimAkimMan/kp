import { nonNegativeNumber, parseJsonObject, requiredString, optionalString } from "@/lib/validation";
import { ApiError } from "@/lib/http/api-error";

export function parseConvertSurveyInput(body: unknown) {
  const input = parseJsonObject(body);
  const operatorId = input.operatorPengelolaId;
  if (operatorId !== undefined && operatorId !== null &&
      (typeof operatorId !== "number" || !Number.isSafeInteger(operatorId) || operatorId < 1)) {
    throw new ApiError("VALIDATION_ERROR", "Operator pengelola harus ID bilangan bulat positif atau null (belum ditugaskan).", 400);
  }
  const target = nonNegativeNumber(input, "target") as number;
  if (target <= 0) throw new ApiError("VALIDATION_ERROR", "Target kegiatan harus lebih besar dari nol.", 400);
  return {
    kode: requiredString(input, "kode"),
    nama: input.nama === undefined ? undefined : requiredString(input, "nama"),
    // Program.periode is non-nullable; empty string is the explicit unset value.
    periode: optionalString(input, "periode") ?? "",
    satuan: requiredString(input, "satuan"),
    target,
    pagu: input.pagu === undefined ? undefined : nonNegativeNumber(input, "pagu") as number | undefined,
    operatorPengelolaId: operatorId as number | null | undefined,
  };
}
