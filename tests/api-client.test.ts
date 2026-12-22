import { describe, expect, it, vi } from "vitest";
import { ApiClient, ApiClientError } from "@/lib/api/client";

describe("API client", () => {
  it("adds authentication, JSON, idempotency, and query data to requests", async () => {
    const fetcher = vi.fn<typeof fetch>(async (input, init) => {
      void input;
      void init;
      return new Response(JSON.stringify({ data: "ok" }), { status: 201 });
    });
    const client = new ApiClient({ baseUrl: "/api/", accessToken: "test-token", fetcher });

    await client.post("/programs", { nama: "Kegiatan" }, {
      idempotencyKey: "create-program-1",
      query: { page: 2, active: true, skip: null },
    });

    const [url, init] = fetcher.mock.calls[0];
    const headers = new Headers(init?.headers);
    expect(url).toBe("/api/programs?page=2&active=true");
    expect(init).toMatchObject({
      method: "POST",
      credentials: "include",
      body: JSON.stringify({ nama: "Kegiatan" }),
    });
    expect(headers.get("authorization")).toBe("Bearer test-token");
    expect(headers.get("content-type")).toBe("application/json");
    expect(headers.get("idempotency-key")).toBe("create-program-1");
  });

  it("rejects invalid pagination before making a request", async () => {
    const fetcher = vi.fn(async () => new Response("{}", { status: 200 }));
    const client = new ApiClient({ fetcher });

    await expect(client.get("/programs", { pageSize: 101 })).rejects.toMatchObject({
      status: 400,
      code: "VALIDATION_ERROR",
    });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("preserves structured API errors", async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({
      error: { code: "FORBIDDEN", message: "Tidak diizinkan.", requestId: "req-1" },
    }), { status: 403 }));
    const client = new ApiClient({ fetcher });

    const request = client.get("/programs");
    await expect(request).rejects.toBeInstanceOf(ApiClientError);
    await expect(request).rejects.toMatchObject({
      name: "ApiClientError",
      status: 403,
      code: "FORBIDDEN",
      message: "Tidak diizinkan.",
      requestId: "req-1",
    });
  });

  it("deduplicates concurrent identical reads and releases the key when settled", async () => {
    let resolveFetch: ((response: Response) => void) | undefined;
    const fetcher = vi.fn(() => new Promise<Response>((resolve) => {
      resolveFetch = resolve;
    }));
    const client = new ApiClient({ fetcher });

    const first = client.get("/programs", { page: 1 });
    const second = client.get("/programs", { page: 1 });
    await Promise.resolve();
    expect(fetcher).toHaveBeenCalledOnce();

    resolveFetch?.(new Response(JSON.stringify({ data: [] }), { status: 200 }));
    await expect(Promise.all([first, second])).resolves.toEqual([{ data: [] }, { data: [] }]);

    const third = client.get("/programs", { page: 1 });
    await Promise.resolve();
    expect(fetcher).toHaveBeenCalledTimes(2);
    resolveFetch?.(new Response(JSON.stringify({ data: [] }), { status: 200 }));
    await third;
  });

  it("never reuses a pending list from before logout or a successful edit", async () => {
    let finishOld!: (response: Response) => void;
    const fetcher = vi.fn<typeof fetch>()
      .mockImplementationOnce(() => new Promise(resolve => { finishOld = resolve; }))
      .mockResolvedValueOnce(Response.json({ data: { loggedOut: true } }))
      .mockResolvedValueOnce(Response.json({ data: ["new"] }));
    const client = new ApiClient({ fetcher });
    const old = client.get("/programs");
    await Promise.resolve();
    await client.post("/auth/logout");
    const fresh = client.get("/programs");
    finishOld(Response.json({ data: ["old"] }));
    await expect(old).resolves.toEqual({ data: ["old"] });
    await expect(fresh).resolves.toEqual({ data: ["new"] });
    expect(fetcher.mock.calls[2][1]).toMatchObject({ cache: "no-store", credentials: "include" });
  });
});
