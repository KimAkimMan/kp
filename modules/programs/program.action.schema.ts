import { ApiError } from "@/lib/http/api-error";
import { isCalendarDate, nonNegativeNumber, parseJsonObject, requiredString } from "@/lib/validation";
import type { CreateCostInput, CreateProgressInput } from "./program.actions";

export function parseProgressInput(body: unknown): CreateProgressInput {
  const input = parseJsonObject(body);
  const status = requiredString(input, "status");
  const tanggal = requiredString(input, "tanggal");
  if (!isCalendarDate(tanggal)) {
    throw new ApiError("VALIDATION_ERROR", "Tanggal progres harus berupa tanggal valid (YYYY-MM-DD).", 400);
  }
  if (!["BELUM_DIKERJAKAN", "SEDANG_DIKERJAKAN", "SELESAI_DIKERJAKAN"].includes(status)) {
    throw new ApiError("VALIDATION_ERROR", "Status progres tidak valid.", 400);
  }
  return {
    tanggal,
    tahap: requiredString(input, "tahap"),
    nilai: nonNegativeNumber(input, "nilai") as number,
    satuan: requiredString(input, "satuan"),
    keterangan: requiredString(input, "keterangan"),
    ...parseCompletionInput(input),
    originalName: typeof input.originalName === "string" ? input.originalName : null,
    status: status as CreateProgressInput["status"],
  };
}

export function parseCostInput(body: unknown): CreateCostInput {
  const input = parseJsonObject(body);
  const tanggal = requiredString(input, "tanggal");
  if (!isCalendarDate(tanggal)) {
    throw new ApiError("VALIDATION_ERROR", "Tanggal biaya harus berupa tanggal valid (YYYY-MM-DD).", 400);
  }
  return {
    tanggal,
    uraian: requiredString(input, "uraian"),
    nominal: nonNegativeNumber(input, "nominal") as number,
    bukti: input.bukti === undefined ? false : input.bukti === true,
  };
}

export function parseCompletionInput(body: unknown) {
  const input = parseJsonObject(body);
  if (input.foto !== undefined && typeof input.foto !== "boolean") {
    throw new ApiError("VALIDATION_ERROR", "Field foto harus boolean.", 400);
  }
  const storageKey = input.storageKey == null ? null : requiredString(input, "storageKey");
  if (input.foto === true && !storageKey) {
    throw new ApiError("INVALID_PROGRESS_UPLOAD", "Unggah foto dokumentasi terlebih dahulu.", 400);
  }
  return { foto: Boolean(storageKey), storageKey };
}
