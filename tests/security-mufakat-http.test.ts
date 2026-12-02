import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { getTrustedClientIp } from "@/lib/http/client-ip";
import { readBoundedFormData } from "@/lib/http/body-limit";
import { loginRateLimiter, operationRateLimiter } from "@/modules/auth/rate-limit";
import { MemoryRateLimitStore, setRateLimitStore } from "@/modules/auth/rate-limit-store";

const request = (ip: string) => new NextRequest("http://localhost/api/auth/login", { headers: { "x-forwarded-for": ip } });
beforeEach(() => {
  vi.stubEnv("TRUSTED_CLIENT_IP_HEADER", "");
  vi.stubEnv("LOGIN_IP_MAX_ATTEMPTS", "60");
  setRateLimitStore(new MemoryRateLimitStore());
});
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe("O01 explicit proxy trust", () => {
  it("ignores arbitrary forwarded headers by default", () => {
    expect(getTrustedClientIp(request("192.0.2.1"))).toBe("unknown");
    expect(getTrustedClientIp(request("192.0.2.2"))).toBe("unknown");
  });
  it("accepts only a single canonical IP from an explicitly trusted header", () => {
    vi.stubEnv("TRUSTED_CLIENT_IP_HEADER", "x-forwarded-for");
    expect(getTrustedClientIp(request("192.0.2.1"))).toBe("192.0.2.1");
    expect(getTrustedClientIp(request("192.0.2.1, 192.0.2.2"))).toBe("unknown");
    expect(getTrustedClientIp(request("forged"))).toBe("unknown");
    expect(getTrustedClientIp(request("2001:0db8:0:0:0:0:0:1"))).toBe(getTrustedClientIp(request("2001:db8::1")));
  });
  it("refuses unsupported proxy configuration", () => {
    vi.stubEnv("TRUSTED_CLIENT_IP_HEADER", "user-agent");
    expect(() => getTrustedClientIp(request("192.0.2.1"))).toThrow();
  });
  it("cannot bypass aggregate login throttling by changing spoofed IP headers", async () => {
    for (let i = 0; i < 60; i++) expect((await loginRateLimiter.check(request(`192.0.2.${i}`), `fixture${i}@example.com`)).allowed).toBe(true);
    const result = await loginRateLimiter.check(request("198.51.100.1"), "other@example.com");
    expect(result.allowed).toBe(false);
    expect(result.retryAfterSeconds).toBeGreaterThan(0);
  });
  it("preserves separate aggregate budgets only with explicit proxy trust", async () => {
    vi.stubEnv("TRUSTED_CLIENT_IP_HEADER", "x-forwarded-for");
    for (let i = 0; i < 60; i++) await loginRateLimiter.check(request("192.0.2.1"), `fixture${i}@example.com`);
    expect((await loginRateLimiter.check(request("192.0.2.1"), "other@example.com")).allowed).toBe(false);
    expect((await loginRateLimiter.check(request("192.0.2.2"), "other@example.com")).allowed).toBe(true);
  });
  it("blocks distributed failures against one normalized account across trusted IPs", async () => {
    vi.stubEnv("TRUSTED_CLIENT_IP_HEADER", "x-forwarded-for");
    for (let i = 0; i < 5; i++) await loginRateLimiter.recordFailure(request(`192.0.2.${i}`), "Fixture@Example.com");
    expect((await loginRateLimiter.check(request("198.51.100.1"), "fixture@example.com")).allowed).toBe(false);
    expect((await loginRateLimiter.check(request("198.51.100.1"), "other@example.com")).allowed).toBe(true);
  });
  it("operation budget follows authenticated user, not spoofable or changing IP", async () => {
    vi.stubEnv("TRUSTED_CLIENT_IP_HEADER", "x-forwarded-for");
    for (let i = 0; i < 60; i++) await operationRateLimiter.check(request(`192.0.2.${i}`), 7);
    expect((await operationRateLimiter.check(request("198.51.100.1"), 7)).allowed).toBe(false);
    expect((await operationRateLimiter.check(request("198.51.100.1"), 8)).allowed).toBe(true);
  });
  it("supports operational IP threshold without removing email failure limits", async () => {
    vi.stubEnv("LOGIN_IP_MAX_ATTEMPTS", "100");
    for (let i = 0; i < 5; i++) await loginRateLimiter.recordFailure(request("192.0.2.1"), "fixture@example.com");
    expect((await loginRateLimiter.check(request("192.0.2.1"), "fixture@example.com")).allowed).toBe(false);
    await loginRateLimiter.clear(request("192.0.2.1"), "fixture@example.com");
    expect((await loginRateLimiter.check(request("192.0.2.1"), "fixture@example.com")).allowed).toBe(true);
  });
});

describe("O01 rate-limit store contract", () => {
  it("memory consume enforces a single-process concurrent budget atomically", async () => {
    const store = new MemoryRateLimitStore();
    const results = await Promise.all(Array.from({ length: 100 }, () => store.consume("fixture", 5, 60_000)));
    expect(results.filter((result) => result.allowed)).toHaveLength(5);
  });
  it("bounded capacity does not globally deny an unrelated new key", async () => {
    const store = new MemoryRateLimitStore(2);
    await store.consume("a", 1, 60_000);
    await store.consume("b", 1, 60_000);
    expect((await store.consume("c", 1, 60_000)).allowed).toBe(true);
  });
  it("uses an installed adapter and propagates outages instead of failing open", async () => {
    const consume = vi.fn().mockRejectedValue(new Error("shared backend unavailable"));
    setRateLimitStore({ consume, check: vi.fn(), delete: vi.fn() });
    await expect(loginRateLimiter.check(request("192.0.2.1"), "fixture@example.com")).rejects.toThrow("shared backend unavailable");
    expect(consume).toHaveBeenCalledWith("login:ip:unknown", 60, 60_000);
  });
});

describe("A07 bounded multipart before parsing", () => {
  function streamed(headers: HeadersInit = {}) {
    let cancelled = false;
    let pulls = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) { pulls++; controller.enqueue(new Uint8Array(8)); },
      cancel() { cancelled = true; },
    });
    const req = new Request("http://localhost/upload", { method: "POST", headers: { "content-type": "multipart/form-data; boundary=fixture", ...headers }, body, duplex: "half" } as RequestInit);
    return { req, cancelled: () => cancelled, pulls: () => pulls };
  }
  it.each<HeadersInit>([{}, { "content-length": "1" }])("counts real streamed bytes and cancels overflow despite missing/false Content-Length (%o)", async (headers) => {
    const stream = streamed(headers);
    const parser = vi.spyOn(Response.prototype, "formData");
    await expect(readBoundedFormData(stream.req, 12)).rejects.toMatchObject({ code: "PAYLOAD_TOO_LARGE", status: 413 });
    expect(stream.cancelled()).toBe(true);
    expect(stream.pulls()).toBeLessThanOrEqual(4);
    expect(parser).not.toHaveBeenCalled();
  });
  it("rejects oversized declared bodies before reading", async () => {
    const stream = streamed({ "content-length": "100" });
    await expect(readBoundedFormData(stream.req, 12)).rejects.toMatchObject({ status: 413 });
    expect(stream.cancelled()).toBe(true);
  });
  it("parses a valid bounded body and retains file and caption", async () => {
    const data = new FormData();
    data.set("file", new File(["fixture"], "fixture.png", { type: "image/png" }));
    data.set("caption", "Foto uji");
    const req = new Request("http://localhost/upload", { method: "POST", body: data });
    const parsed = await readBoundedFormData(req, 4096);
    expect(parsed.get("caption")).toBe("Foto uji");
    expect((parsed.get("file") as File).size).toBe(7);
  });
  it("maps malformed multipart to validation error", async () => {
    const req = new Request("http://localhost/upload", { method: "POST", headers: { "content-type": "multipart/form-data; boundary=x" }, body: "broken" });
    await expect(readBoundedFormData(req, 4096)).rejects.toMatchObject({ status: 400 });
  });
});
