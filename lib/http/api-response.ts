import { NextResponse } from "next/server";
import { unstable_rethrow } from "next/navigation";
import { Prisma } from "@/generated/prisma/client";
import { serializePrismaValue } from "@/lib/serializers";
import { isApiError } from "./api-error";
import type { PaginationMeta } from "@/lib/pagination";

export function successResponse<T>(data: T, status = 200) {
  return NextResponse.json({ data: serializePrismaValue(data) }, { status });
}

export function paginatedResponse<T>(
  data: T[],
  meta: PaginationMeta,
  status = 200,
) {
  return NextResponse.json(
    { data: serializePrismaValue(data), meta },
    { status },
  );
}

export function errorResponse(error: unknown, requestId?: string) {
  // Redirect/prerender bailout adalah kontrol alur Next, bukan API error.
  unstable_rethrow(error);
  const withRequestId = (body: Record<string, unknown>) => ({
    ...body,
    error: {
      ...(body.error as Record<string, unknown>),
      ...(requestId ? { requestId } : {}),
    },
  });
  if (isApiError(error)) {
    return NextResponse.json(
      withRequestId({
        error: {
          code: error.code,
          message: error.message,
          ...(error.details === undefined ? {} : { details: error.details }),
        },
      }),
      { status: error.status },
    );
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") {
      return NextResponse.json(
        withRequestId({ error: { code: "CONFLICT", message: "Data sudah terdaftar." } }),
        { status: 409 },
      );
    }
    if (error.code === "P2025") {
      return NextResponse.json(
        withRequestId({ error: { code: "NOT_FOUND", message: "Data tidak ditemukan." } }),
        { status: 404 },
      );
    }
  }

  console.error("Unhandled API error:", error);
  return NextResponse.json(
    withRequestId({
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "Terjadi kesalahan pada server.",
      },
    }),
    { status: 500 },
  );
}
