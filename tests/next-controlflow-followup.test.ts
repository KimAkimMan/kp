import { beforeEach, describe, expect, it, vi } from "vitest";
import { redirect } from "next/navigation";

const mocks = vi.hoisted(() => ({ headers: vi.fn(), token: vi.fn() }));
vi.mock("next/headers", () => ({ headers: mocks.headers }));
vi.mock("@/modules/auth/auth.context", () => ({ getSessionToken: mocks.token }));

import { handleRoute } from "@/lib/http/route-handler";
import { errorResponse } from "@/lib/http/api-response";
import { ApiError } from "@/lib/http/api-error";

function frameworkSignal() {
  try { redirect("/fixture-next-control-flow"); } catch (error) { return error; }
  throw new Error("Redirect tidak melempar signal");
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.headers.mockResolvedValue(new Headers());
  mocks.token.mockResolvedValue(null);
});

describe("A32 Next framework control flow", () => {
  it("tidak mengubah signal redirect handler menjadi error aplikasi 500", async () => {
    const signal = frameworkSignal();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(handleRoute(async () => { throw signal; })).rejects.toBe(signal);
    expect(log).not.toHaveBeenCalled();
    log.mockRestore();
  });

  it("meneruskan signal dari pembacaan headers sebelum handler berjalan", async () => {
    const signal = frameworkSignal();
    mocks.headers.mockRejectedValue(signal);
    const handler = vi.fn();
    await expect(handleRoute(handler)).rejects.toBe(signal);
    expect(handler).not.toHaveBeenCalled();
  });

  it("meneruskan signal cookies/session, bukan menganggapnya anonim", async () => {
    const signal = frameworkSignal();
    mocks.token.mockRejectedValue(signal);
    await expect(handleRoute(async () => new Response())).rejects.toBe(signal);
  });

  it("meneruskan signal pada pembacaan header idempotensi", async () => {
    const signal = frameworkSignal();
    mocks.headers.mockResolvedValueOnce(new Headers()).mockRejectedValueOnce(signal);
    await expect(handleRoute(async () => new Response())).rejects.toBe(signal);
  });

  it("mapper error langsung juga tidak menelan signal framework", () => {
    const signal = frameworkSignal();
    expect(() => errorResponse(signal)).toThrow(signal as Error);
  });

  it("ApiError tetap dipetakan ke respons Indonesia, bukan dilempar", async () => {
    const response = await handleRoute(async () => { throw new ApiError("FORBIDDEN", "Akses ditolak.", 403); });
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ error: { code: "FORBIDDEN", message: "Akses ditolak." } });
  });
});
