import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { AuthenticatedUser } from "@/modules/auth/auth.types";
import { MAX_FILE_SIZE } from "@/lib/storage";

const mocks = vi.hoisted(() => ({ assertSurvey: vi.fn(), addPhoto: vi.fn(), requireRole: vi.fn() }));
vi.mock("@/modules/surveys/survey-photo.repository", () => ({ surveyPhotoRepository: {
  assertSurvey: mocks.assertSurvey, addPhoto: mocks.addPhoto,
} }));
vi.mock("@/modules/surveys/survey.repository", () => ({ surveyRepository: {} }));
vi.mock("@/modules/storage/direct-upload.service", () => ({
  completeDirectUpload: vi.fn(), presignDirectUpload: vi.fn(), presignDownload: vi.fn(),
}));
vi.mock("@/modules/auth/auth.context", () => ({ requireRole: mocks.requireRole, requireUser: vi.fn() }));
vi.mock("@/modules/auth/rate-limit", () => ({ operationRateLimiter: { check: vi.fn(async () => ({ allowed: true })) } }));
vi.mock("@/lib/http/route-handler", () => ({
  handleRoute: async (handler: () => Promise<Response>) => {
    try { return await handler(); } catch (error) {
      const e = error as { status: number; code: string };
      return Response.json({ error: { code: e.code } }, { status: e.status });
    }
  },
}));
import { surveyPhotoService } from "@/modules/surveys/survey-photo.service";
import { POST } from "@/app/api/surveys/[id]/photos/route";

const user: AuthenticatedUser = { id: 7, nama: "Penguji", email: "uji@example.com", role: "OPERATOR",
  sessionId: "fixture", createdAt: new Date(0), updatedAt: new Date(0) };
const headers = [
  { mime: "image/jpeg", bytes: [255, 216, 255, 224] },
  { mime: "image/png", bytes: [137, 80, 78, 71, 13, 10, 26, 10] },
  { mime: "image/gif", bytes: Array.from(Buffer.from("GIF89a")) },
  { mime: "image/gif", bytes: Array.from(Buffer.from("GIF87a")) },
  { mime: "image/webp", bytes: Array.from(Buffer.from("RIFF\u0004\u0000\u0000\u0000WEBP")) },
];
function photo(bytes: number[], mime: string) { return new File([new Uint8Array(bytes)], "foto.fixture", { type: mime }); }
beforeEach(() => {
  vi.clearAllMocks();
  mocks.assertSurvey.mockResolvedValue({ id: "survey", surveyorId: 7 });
  mocks.addPhoto.mockResolvedValue({ id: "photo" });
  mocks.requireRole.mockResolvedValue(user);
});

describe("A07 multipart image validation before persistence", () => {
  it.each(headers)("menerima signature $mime yang cocok", async ({ mime, bytes }) => {
    const file = photo(bytes, mime);
    await expect(surveyPhotoService.addPhoto("survey", { file, caption: "Tetap", latitude: -6, longitude: 108 }, user)).resolves.toEqual({ id: "photo" });
    expect(mocks.addPhoto).toHaveBeenCalledWith({ surveyId: "survey", uploadedById: 7, file, caption: "Tetap", latitude: -6, longitude: 108 });
  });
  it.each(["image/jpeg", "image/png", "image/gif", "image/webp", "image/svg+xml", "text/html"])("menolak konten HTML dengan MIME %s", async (mime) => {
    await expect(surveyPhotoService.addPhoto("survey", { file: new File(["<script>alert(1)</script>"], "foto.jpg", { type: mime }) }, user)).rejects.toMatchObject({ code: "INVALID_FILE_TYPE", status: 400 });
    expect(mocks.addPhoto).not.toHaveBeenCalled();
  });
  it.each(headers)("menolak signature $mime terpotong", async ({ mime, bytes }) => {
    await expect(surveyPhotoService.addPhoto("survey", { file: photo(bytes.slice(0, 2), mime) }, user)).rejects.toMatchObject({ status: 400 });
    expect(mocks.addPhoto).not.toHaveBeenCalled();
  });
  it.each(["image/gif", "image/webp"])("menolak signature high-bit yang menyerupai ASCII (%s)", async (mime) => {
    const valid = headers.find((header) => header.mime === mime)!;
    const bytes = valid.bytes.map((byte) => byte | 0x80);
    await expect(surveyPhotoService.addPhoto("survey", { file: photo(bytes, mime) }, user)).rejects.toMatchObject({ code: "INVALID_FILE_TYPE" });
    expect(mocks.addPhoto).not.toHaveBeenCalled();
  });
  it("menolak MIME berbeda dari signature", async () => {
    await expect(surveyPhotoService.addPhoto("survey", { file: photo(headers[1].bytes, "image/jpeg") }, user)).rejects.toMatchObject({ code: "INVALID_FILE_TYPE" });
    expect(mocks.addPhoto).not.toHaveBeenCalled();
  });
  it("menolak file kosong", async () => {
    await expect(surveyPhotoService.addPhoto("survey", { file: photo([], "image/jpeg") }, user)).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });
    expect(mocks.addPhoto).not.toHaveBeenCalled();
  });
  it("menolak oversized sebelum membaca byte", async () => {
    const file = photo(headers[0].bytes, "image/jpeg");
    Object.defineProperty(file, "size", { value: MAX_FILE_SIZE + 1 });
    const read = vi.spyOn(file, "slice");
    await expect(surveyPhotoService.addPhoto("survey", { file }, user)).rejects.toMatchObject({ code: "FILE_TOO_LARGE", status: 400 });
    expect(read).not.toHaveBeenCalled();
    expect(mocks.addPhoto).not.toHaveBeenCalled();
  });
  it("tetap menerima batas ukuran existing", async () => {
    const file = photo(headers[0].bytes, "image/jpeg");
    Object.defineProperty(file, "size", { value: MAX_FILE_SIZE });
    await surveyPhotoService.addPhoto("survey", { file }, user);
    expect(mocks.addPhoto).toHaveBeenCalledOnce();
  });
  it("tetap menolak survey operator lain sebelum membaca byte", async () => {
    mocks.assertSurvey.mockResolvedValue({ surveyorId: 99 });
    const file = photo(headers[0].bytes, "image/jpeg");
    const read = vi.spyOn(file, "slice");
    await expect(surveyPhotoService.addPhoto("survey", { file }, user)).rejects.toMatchObject({ status: 403 });
    expect(read).not.toHaveBeenCalled();
    expect(mocks.addPhoto).not.toHaveBeenCalled();
  });
  it.each([null, "bukan-file"])("multipart menolak entry file %s", async (file) => {
    const body = new FormData();
    if (file !== null) body.set("file", file);
    const response = await POST(new NextRequest("http://localhost/api/surveys/survey/photos", { method: "POST", body }), { params: Promise.resolve({ id: "survey" }) });
    expect(response.status).toBe(400);
    expect(mocks.addPhoto).not.toHaveBeenCalled();
  });
  it("multipart valid tetap 201 tanpa mengubah jalur UI", async () => {
    const body = new FormData();
    body.set("file", photo(headers[0].bytes, "image/jpeg"));
    body.set("caption", "Foto survey");
    const response = await POST(new NextRequest("http://localhost/api/surveys/survey/photos", { method: "POST", body }), { params: Promise.resolve({ id: "survey" }) });
    expect(response.status).toBe(201);
    expect(mocks.addPhoto).toHaveBeenCalledWith(expect.objectContaining({ surveyId: "survey", caption: "Foto survey", uploadedById: 7 }));
  });
});
