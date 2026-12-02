import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const request = (ip: string) => new NextRequest("http://localhost/api/auth/login", {
  headers: { "x-forwarded-for": ip },
});

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });

async function freshLimiter() {
  vi.resetModules();
  // Simulate an ingress that overwrites XFF with one validated client IP.
  // Separate security-mufakat tests cover the safe untrusted-header default.
  vi.stubEnv("TRUSTED_CLIENT_IP_HEADER", "x-forwarded-for");
  vi.spyOn(Date, "now").mockReturnValue(1_800_000_000_000);
  return (await import("@/modules/auth/rate-limit")).loginRateLimiter;
}

describe("A09 kapasitas login", () => {
  it("membatasi percobaan satu IP meski email selalu berbeda", async () => {
    const limiter = await freshLimiter();
    const req = request("192.0.2.1");
    for (let i = 0; i < 60; i++) {
      expect((await limiter.check(req, `fixture${i}@example.com`)).allowed).toBe(true);
    }
    expect((await limiter.check(req, "berikutnya@example.com")).allowed).toBe(false);
    expect((await limiter.check(request("192.0.2.2"), "sah@example.com")).allowed).toBe(true);
  });

  it("kapasitas key penuh tidak memblokir IP dan email baru secara global", async () => {
    const limiter = await freshLimiter();
    for (let i = 0; i < 10_010; i++) {
      await limiter.recordFailure(request(`fixture-ip-${i}`), `fixture${i}@example.com`);
    }
    expect((await limiter.check(request("192.0.2.3"), "pengguna-sah@example.com")).allowed).toBe(true);
  });

  it("login sukses tidak menghapus batas agregat IP", async () => {
    const limiter = await freshLimiter();
    const req = request("192.0.2.4");
    for (let i = 0; i < 60; i++) {
      await limiter.check(req, "sah@example.com");
      await limiter.clear(req, "sah@example.com");
    }
    expect((await limiter.check(req, "sah@example.com")).allowed).toBe(false);
  });

  it("batas agregat IP habis setelah satu menit", async () => {
    const limiter = await freshLimiter();
    const req = request("192.0.2.5");
    for (let i = 0; i < 60; i++) await limiter.check(req, "sah@example.com");
    vi.spyOn(Date, "now").mockReturnValue(1_800_000_060_001);
    expect((await limiter.check(req, "sah@example.com")).allowed).toBe(true);
  });
});
