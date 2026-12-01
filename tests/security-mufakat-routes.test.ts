import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { ApiError } from "@/lib/http/api-error";
import { MemoryIdempotencyStore, setIdempotencyStore } from "@/lib/idempotency-store";

const m = vi.hoisted(() => ({ login: vi.fn(), check: vi.fn(), clear: vi.fn(), failure: vi.fn(), cookie: vi.fn(), auth: vi.fn(), parent: vi.fn(), photo: vi.fn() }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "Idempotency-Key": "same-fixture-key" }),
  cookies: async () => ({ set: m.cookie }),
}));
vi.mock("@/modules/auth/auth.context", () => ({ SESSION_COOKIE: "kp_session", getSessionToken: async () => null, requireUser: m.auth, requireRole: m.auth }));
vi.mock("@/modules/auth/auth.service", () => ({ authService: { login: m.login } }));
vi.mock("@/modules/auth/rate-limit", () => ({ loginRateLimiter: { check: m.check, clear: m.clear, recordFailure: m.failure }, operationRateLimiter: { check: m.check } }));
vi.mock("@/modules/surveys/survey-photo.service", () => ({ surveyPhotoService: { assertCanManage: m.parent, addPhoto: m.photo } }));
vi.mock("@/lib/storage", () => ({ MAX_FILE_SIZE: 128 }));

import { POST as login } from "@/app/api/auth/login/route";
import { POST as upload } from "@/app/api/surveys/[id]/photos/route";

beforeEach(() => {
  vi.clearAllMocks();
  setIdempotencyStore(new MemoryIdempotencyStore());
  m.auth.mockResolvedValue({ id: 7, role: "OPERATOR" });
  m.parent.mockResolvedValue({ id: "survey" });
  m.photo.mockResolvedValue({ id: "photo" });
  m.check.mockResolvedValue({ allowed: true });
  m.login.mockImplementation(async ({ email }) => ({ accessToken: email, user: { email }, expiresAt: new Date(0) }));
});
const credentials = (email: string) => new NextRequest("http://localhost/api/auth/login", { method: "POST", headers: { "content-type": "application/json", "Idempotency-Key": "same-fixture-key" }, body: JSON.stringify({ email, password: "fixture-password" }) });

describe("A01 real route does not reserve/replay auth responses", () => {
  it("same anonymous key for different users returns only their own tokens and calls limiter each time", async () => {
    const first = await login(credentials("first@example.com"));
    const second = await login(credentials("second@example.com"));
    expect(await first.json()).toMatchObject({ data: { accessToken: "first@example.com" } });
    expect(await second.json()).toMatchObject({ data: { accessToken: "second@example.com" } });
    expect(second.headers.get("x-idempotent")).toBeNull();
    expect(second.headers.get("cache-control")).toBe("no-store");
    expect(m.login).toHaveBeenCalledTimes(2);
    expect(m.check).toHaveBeenCalledTimes(2);
    expect(m.cookie).toHaveBeenLastCalledWith("kp_session", "second@example.com", expect.objectContaining({ httpOnly: true }));
  });
  it("ignores previously poisoned token entries rather than replaying before authentication", async () => {
    const store = new MemoryIdempotencyStore();
    await store.set("POST|/api/auth/login|anon|same-fixture-key", { status: 200, body: { data: { accessToken: "victim-token" } } }, 60_000);
    setIdempotencyStore(store);
    m.login.mockRejectedValue(new ApiError("INVALID_CREDENTIALS", "Email atau kata sandi tidak sesuai.", 401));
    const result = await login(credentials("attacker@example.com"));
    expect(result.status).toBe(401);
    expect(JSON.stringify(await result.json())).not.toContain("victim-token");
    expect(m.failure).toHaveBeenCalledOnce();
  });
});

describe("A07 multipart route", () => {
  const ctx = { params: Promise.resolve({ id: "survey" }) };
  it.each([403, 404])("rejects inaccessible parent (%s) before consuming multipart stream", async (status) => {
    m.parent.mockRejectedValue(new ApiError("FORBIDDEN", "Tidak diizinkan.", status));
    const form = new FormData();
    form.set("file", new File(["fixture"], "fixture.png", { type: "image/png" }));
    const req = new NextRequest("http://localhost/api/surveys/survey/photos", { method: "POST", body: form });
    const result = await upload(req, ctx);
    expect(result.status).toBe(status);
    expect(req.bodyUsed).toBe(false);
    expect(m.photo).not.toHaveBeenCalled();
  });
  it("rejects chunked oversized multipart without delegating to storage", async () => {
    let cancelled = false;
    const body = new ReadableStream<Uint8Array>({
      pull(c) { c.enqueue(new Uint8Array(8192)); }, cancel() { cancelled = true; },
    });
    const req = new NextRequest("http://localhost/api/surveys/survey/photos", { method: "POST", headers: { "content-type": "multipart/form-data; boundary=fixture" }, body, duplex: "half" } as ConstructorParameters<typeof NextRequest>[1]);
    const result = await upload(req, ctx);
    expect(result.status).toBe(413);
    expect(cancelled).toBe(true);
    expect(m.photo).not.toHaveBeenCalled();
  });
  it("retains valid legacy multipart flow", async () => {
    const form = new FormData();
    form.set("file", new File(["fixture"], "fixture.png", { type: "image/png" }));
    form.set("caption", "Foto fixture");
    const req = new NextRequest("http://localhost/api/surveys/survey/photos", { method: "POST", body: form });
    const result = await upload(req, ctx);
    expect(result.status).toBe(201);
    expect(m.photo).toHaveBeenCalledWith("survey", expect.objectContaining({ caption: "Foto fixture", file: expect.objectContaining({ size: 7, type: "image/png" }) }), expect.objectContaining({ id: 7 }));
  });
});
