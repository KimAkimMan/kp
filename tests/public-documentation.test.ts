import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiClient } from "@/lib/api/client";
import { programApi } from "@/modules/programs/program.client";

vi.mock("@/lib/api/client", () => ({
  apiClient: { request: vi.fn() },
}));

describe("public landing documentation", () => {
  beforeEach(() => vi.clearAllMocks());

  it("requests the latest documentation without using a cached response", () => {
    programApi.documentation();

    expect(apiClient.request).toHaveBeenCalledWith("/public/documentation", {
      method: "GET",
      cache: "no-store",
    });
  });

  it("requests projects and summaries without using cached responses", () => {
    programApi.public({ page: 1, pageSize: 6 });
    programApi.publicSummary();
    programApi.publicAchievements();

    expect(apiClient.request).toHaveBeenNthCalledWith(
      1,
      "/public/programs",
      expect.objectContaining({ method: "GET", cache: "no-store" }),
    );
    expect(apiClient.request).toHaveBeenNthCalledWith(
      2,
      "/public/summary",
      expect.objectContaining({ method: "GET", cache: "no-store" }),
    );
    expect(apiClient.request).toHaveBeenNthCalledWith(
      3,
      "/public/achievements",
      expect.objectContaining({ method: "GET", cache: "no-store" }),
    );
  });
});
