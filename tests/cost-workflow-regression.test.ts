import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  post: vi.fn(),
  patch: vi.fn(),
}));

vi.mock("@/lib/api/client", async (original) => ({
  ...await original<typeof import("@/lib/api/client")>(),
  apiClient: {
    post: mocks.post,
    patch: mocks.patch,
    get: vi.fn(),
  },
}));

import { programApi } from "@/modules/programs/program.client";
import { ConfirmationProvider } from "@/app/components/ui/ConfirmationProvider";
import { ProgramsView } from "@/app/components/views/ProgramsView";
import { ScheduleView } from "@/app/components/views/ScheduleView";
import { ScheduleVerifySections } from "@/app/components/views/schedule/ScheduleVerifySections";
import { mapApiProgramToProgram } from "@/app/utils/api-mappers";
import type { User } from "@/app/types";

const admin: User = { id: 1, nama: "Admin Uji", email: "admin@example.test", role: "Admin" };
const operator: User = { id: 7, nama: "Operator Uji", email: "operator@example.test", role: "Operator" };

const program = mapApiProgramToProgram({
  id: 9, nama: "Jalan Desa", status: "SEDANG_DIKERJAKAN", target: 100, realisasi: 100,
  pagu: 500000, penggunaan: 50000, operatorPengelolaId: operator.id, operatorPengelola: operator.nama,
  costs: [{ status: "DIAJUKAN" }, { status: "DITOLAK" }, { status: "DIVERIFIKASI" }],
});

afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

describe("#17 cost submission and Admin verification workflow", () => {
  it("exposes a review entry for Admin while a completed target still has unreviewed costs", () => {
    const render = (currentUser: User, costs = program.costs) => renderToStaticMarkup(createElement(ProgramsView, {
      currentUser, programs: [{ ...program, costs }], onViewProgram: vi.fn(), onOpenScheduleModal: vi.fn(),
      onClaimProgram: vi.fn(), onNavigateSchedulePage: vi.fn(), onAcceptAssignment: vi.fn(),
      onReleaseAssignment: vi.fn(), onDeleteAssignment: vi.fn(),
    }));
    expect(render(admin)).toContain("Verifikasi Biaya (1)");
    expect(render(admin, program.costs.filter((cost) => cost.status !== "DIAJUKAN"))).not.toContain("Verifikasi Biaya");
    expect(render(operator)).not.toContain("Verifikasi Biaya");
  });

  it("gives the assigned operator a submission action and Admin a verification panel", () => {
    const render = (currentUser: User, row = program) => renderToStaticMarkup(createElement(
      ConfirmationProvider, null, createElement(ScheduleView, {
        currentUser, programs: [row], selectedProgramId: row.id, onSelectProgramId: vi.fn(),
        onBack: vi.fn(), onOpenScheduleModal: vi.fn(), onOpenCostModal: vi.fn(), onSaveProgress: vi.fn(),
        onMarkComplete: vi.fn(), onNotify: vi.fn(), onVerifyCost: vi.fn(),
      }),
    ));
    expect(render(operator)).toContain("Ajukan Biaya");
    expect(render(operator, { ...program, status: "Selesai Dikerjakan" })).not.toContain("Ajukan Biaya");
    expect(render(operator, { ...program, operatorPengelolaId: null, operatorPengelola: null })).not.toContain("Ajukan Biaya");
    expect(render(admin)).toContain("Verifikasi Laporan Biaya");
    expect(render(admin)).not.toContain("Ajukan Biaya");
  });

  it("uploads an optional receipt before creating the pending cost and preserves the idempotency key", async () => {
    const proof = new File(["receipt"], "nota.pdf", { type: "application/pdf" });
    const upload = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", upload);
    mocks.post
      .mockResolvedValueOnce({ data: { uploadUrl: "https://storage.test/upload", storageKey: "programs/9/receipts/7/nota.pdf" } })
      .mockResolvedValueOnce({ data: { id: 12, status: "DIAJUKAN" } });

    await programApi.addCost(
      9,
      { tanggal: "2026-12-23", uraian: "Material", nominal: 125000 },
      { idempotencyKey: "cost-op-1", proof },
    );

    expect(mocks.post).toHaveBeenNthCalledWith(1, "/programs/9/costs", {
      action: "presign", originalName: "nota.pdf", mimeType: "application/pdf", fileSize: proof.size,
    });
    expect(upload).toHaveBeenCalledWith("https://storage.test/upload", {
      method: "PUT", body: proof, headers: { "Content-Type": "application/pdf" },
    });
    expect(mocks.post).toHaveBeenNthCalledWith(2, "/programs/9/costs", {
      tanggal: "2026-12-23", uraian: "Material", nominal: 125000,
      document: {
        originalName: "nota.pdf", mimeType: "application/pdf", fileSize: proof.size,
        storageKey: "programs/9/receipts/7/nota.pdf",
      },
    }, { idempotencyKey: "cost-op-1" });
  });

  it("does not create a cost when the direct receipt upload fails", async () => {
    const proof = new File(["receipt"], "nota.pdf", { type: "application/pdf" });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 503 })));
    mocks.post.mockResolvedValueOnce({ data: { uploadUrl: "https://storage.test/upload", storageKey: "programs/9/receipts/7/nota.pdf" } });

    await expect(programApi.addCost(9, { tanggal: "2026-12-23", uraian: "Material", nominal: 125000 }, {
      idempotencyKey: "cost-op-2", proof,
    })).rejects.toThrow("Bukti biaya gagal diunggah");
    expect(mocks.post).toHaveBeenCalledOnce();
  });

  it("reuses the uploaded receipt and operation key if the final POST response is lost", async () => {
    const proof = new File(["receipt"], "nota.pdf", { type: "application/pdf" });
    const options = { idempotencyKey: "cost-op-3", proof };
    const input = { tanggal: "2026-12-23", uraian: "Material", nominal: 125000 };
    const storageKey = "programs/9/receipts/7/nota.pdf";
    const upload = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", upload);
    mocks.post
      .mockResolvedValueOnce({ data: { uploadUrl: "https://storage.test/upload", storageKey } })
      .mockRejectedValueOnce(new TypeError("connection lost"))
      .mockResolvedValueOnce({ data: { cost: { id: 12, status: "DIAJUKAN" } } });

    await expect(programApi.addCost(9, input, options)).rejects.toThrow("connection lost");
    await programApi.addCost(9, input, { ...options });

    expect(upload).toHaveBeenCalledOnce();
    expect(mocks.post).toHaveBeenCalledTimes(3);
    expect(mocks.post.mock.calls[2]).toEqual(mocks.post.mock.calls[1]);
    expect(mocks.post.mock.calls[2][1].document.storageKey).toBe(storageKey);
    expect(mocks.post.mock.calls[2][2].idempotencyKey).toBe(options.idempotencyKey);
  });

  it.each([
    { decision: "APPROVED" },
    { decision: "REJECTED", rejectionReason: "Bukti tidak terbaca" },
  ] as const)("forwards an Admin $decision decision to the selected cost", async (input) => {
    mocks.patch.mockResolvedValue({ data: { id: 12 } });
    await programApi.verifyCost(12, input);
    expect(mocks.patch).toHaveBeenCalledWith("/costs/12", input);
  });

  it("shows pending actions and receipt links only to Admin, with verified rows in history", () => {
    const costItems = [
      {
        id: 12, tanggal: "2026-12-23", uraian: "Material pending", nominal: 125000, status: "DIAJUKAN",
        rejectionReason: null, keterangan: null, inputBy: { id: 7, nama: "Operator Uji" },
        documents: [{ id: "doc-1", originalName: "nota.pdf" }],
      },
      {
        id: 13, tanggal: "2026-12-22", uraian: "Material approved", nominal: 50000, status: "DIVERIFIKASI",
        rejectionReason: null, keterangan: null, verifiedBy: { id: 1, nama: "Admin Uji" }, verifiedAt: "2026-12-23",
      },
    ];
    const formatDate = (date?: string) => date ?? "-";
    const adminMarkup = renderToStaticMarkup(createElement(ScheduleVerifySections, {
      currentUser: admin, loadingCosts: false, costItems,
      onVerifyOpen: vi.fn(), formatDate,
    }));
    expect(adminMarkup).toContain("Material pending");
    expect(adminMarkup).toContain("Setujui");
    expect(adminMarkup).toContain("Tolak");
    expect(adminMarkup).toContain("Buka bukti nota.pdf");
    expect(adminMarkup).toContain("Riwayat Verifikasi Biaya (1)");
    expect(adminMarkup).toContain("Material approved");
    expect(renderToStaticMarkup(createElement(ScheduleVerifySections, {
      currentUser: operator, loadingCosts: false, costItems,
      onVerifyOpen: vi.fn(), formatDate,
    }))).toBe("");
  });
});
