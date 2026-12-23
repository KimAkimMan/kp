import { ApiError } from "./http/api-error";

export function parseJsonObject(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new ApiError(
      "VALIDATION_ERROR",
      "Body request harus berupa object JSON.",
      400,
    );
  }

  return value as Record<string, unknown>;
}

/** Date.parse saja dapat menggeser 31 Februari ke bulan Maret. */
export function isCalendarDate(value: string): boolean {
  if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function requiredString(
  input: Record<string, unknown>,
  field: string,
): string {
  const value = input[field];
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new ApiError(
      "VALIDATION_ERROR",
      `Field ${field} wajib berupa teks dan tidak boleh kosong.`,
      400,
    );
  }

  return value.trim();
}

export function emailString(
  input: Record<string, unknown>,
  field = "email",
): string {
  const value = requiredString(input, field).toLowerCase();
  if (value.length > 191 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
    throw new ApiError("VALIDATION_ERROR", `Field ${field} harus berupa email valid.`, 400);
  }
  return value;
}

export function passwordString(
  input: Record<string, unknown>,
  field = "password",
): string {
  const value = requiredString(input, field);
  if (value.length < 8 || value.length > 255) {
    throw new ApiError("VALIDATION_ERROR", `Field ${field} harus 8 sampai 255 karakter.`, 400);
  }
  return value;
}

export function optionalString(
  input: Record<string, unknown>,
  field: string,
): string | undefined {
  const value = input[field];
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "string") {
    throw new ApiError(
      "VALIDATION_ERROR",
      `Field ${field} harus berupa teks.`,
      400,
    );
  }

  return value.trim();
}

export function nonNegativeNumber(
  input: Record<string, unknown>,
  field: string,
  required = true,
): number | undefined {
  const value = input[field];
  if (value === undefined || value === null || value === "") {
    if (required) {
      throw new ApiError(
        "VALIDATION_ERROR",
        `Field ${field} wajib berupa angka.`,
        400,
      );
    }
    return undefined;
  }

  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < 0
  ) {
    throw new ApiError(
      "VALIDATION_ERROR",
      `Field ${field} harus berupa angka nol atau lebih.`,
      400,
    );
  }

  return value;
}

export function positiveIntegerParam(value: string, field: string): number {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new ApiError(
      "VALIDATION_ERROR",
      `Parameter ${field} harus berupa bilangan bulat positif.`,
      400,
    );
  }

  return parsed;
}

export function optionalNullableNumber(
  input: Record<string, unknown>,
  field: string,
): number | null | undefined {
  const value = input[field];
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "number" || !Number.isFinite(value) || value < 1) {
    throw new ApiError(
      "VALIDATION_ERROR",
      `Field ${field} harus berupa bilangan bulat positif.`,
      400,
    );
  }
  return value;
}
