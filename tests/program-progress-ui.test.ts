import React, { type ReactElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ScheduleView } from "@/app/components/views/ScheduleView";
import { ScheduleProgressForm } from "@/app/components/views/schedule/ScheduleProgressForm";
import { ScheduleProgramDetails } from "@/app/components/views/schedule/ScheduleProgramDetails";
import { ScheduleVerifySections } from "@/app/components/views/schedule/ScheduleVerifySections";
import { useAppState } from "@/app/hooks/useAppState";
import { ApiClientError } from "@/lib/api/client";
import type { Program, User } from "@/app/types";

const mocks = vi.hoisted(() => ({
  post: vi.fn(), syncSaved: vi.fn(), upload: vi.fn(), ask: vi.fn(),
  values: new Map<number, unknown>(), setters: [] as ReturnType<typeof vi.fn>[],
}));
vi.mock("react", async original => ({
  ...await original<typeof import("react")>(),
  useEffect: vi.fn(), useCallback: (fn: unknown) => fn, useRef: (current: unknown) => ({ current }),
  useState: (initial: unknown) => {
    const i = mocks.setters.length;
    const set = vi.fn();
    mocks.setters.push(set);
    return [mocks.values.get(i) ?? initial, set];
  },
}));
vi.mock("@/app/components/ui/ConfirmationProvider", () => ({
  useConfirmation: () => ({ ask: mocks.ask }), useDirtyForm: vi.fn(),
}));
vi.mock("@/app/hooks/useAppData", () => ({
  useAppData: () => ({ programs: [program], users: [], surveys: [], adviceRecords: [], syncSavedProgram: mocks.syncSaved }),
}));
vi.mock("@/lib/api/client", async original => ({
  ...await original<typeof import("@/lib/api/client")>(), apiClient: { post: mocks.post },
}));
const operator = { id: 7, nama: "Operator", role: "Operator" } as User;
const program: Program = {
  id: 1, nama: "Jalan", operatorPengelolaId: 7, satuan: "ha", realisasi: 0.1, target: 0.3,
  kode: "P-1", kategori: "Jalan", lokasi: "Desa", periode: "2026", targetAwal: 0.3,
  update: "", sumber: "", catatan: "", pagu: 1000, penggunaan: 0,
  status: "Sedang Dikerjakan", histories: [], costs: [],
};
const files = [new File(["image"], "foto.jpg", { type: "image/jpeg" })];
const input = {
  catatan: "Pekerjaan", tanggal: "2026-12-23", tahap: "Awal", realisasi: 0.2,
  status: "Sedang Dikerjakan" as const, photoFiles: files,
};
const storageKey = "progress/1/photos/7/test.jpg";
const uploadUrl = "https://storage.test/photo";

beforeEach(() => {
  vi.resetAllMocks();
  mocks.setters.length = 0;
  mocks.values.clear();
  mocks.upload.mockResolvedValue({ ok: true });
  vi.stubGlobal("fetch", mocks.upload);
  mocks.post.mockResolvedValueOnce({ data: { storageKey, uploadUrl } }).mockResolvedValueOnce({ data: { storageKey } });
});
afterEach(() => vi.unstubAllGlobals());

function useTestApp() {
  return useAppState({ currentUser: operator, hasDraft: () => false, onSessionChange: vi.fn() });
}

describe("progress and completion client", () => {
  it("reuses the same ID and files after a lost POST, then creates a new operation after success", async () => {
    const app = useTestApp();
    const saved = { data: { program: { ...program, realisasi: 0.3, status: "SEDANG_DIKERJAKAN" } } };
    mocks.post.mockRejectedValueOnce(new TypeError("offline")).mockResolvedValueOnce(saved);
    expect(await app.handleSaveProgress(input)).toBe(false);
    expect(mocks.syncSaved).not.toHaveBeenCalled();
    expect(await app.handleSaveProgress(input)).toBe(true);
    expect(mocks.syncSaved).toHaveBeenCalledWith(expect.objectContaining({ realisasi: 0.3 }));
    expect(mocks.upload).toHaveBeenCalledOnce();
    expect(mocks.post).toHaveBeenCalledTimes(4);
    const first = mocks.post.mock.calls[2];
    expect(first).toEqual(["/programs/1/progress", expect.objectContaining({ storageKey, nilai: 0.2 }), { idempotencyKey: expect.any(String) }]);
    expect(mocks.post.mock.calls[3]).toEqual(first);
    mocks.post.mockResolvedValueOnce({ data: { storageKey: "new-key", uploadUrl } })
      .mockResolvedValueOnce({ data: {} }).mockResolvedValueOnce(saved);
    expect(await app.handleSaveProgress(input)).toBe(true);
    expect(mocks.post.mock.calls[6][2].idempotencyKey).not.toBe(first[2].idempotencyKey);
  });

  it("uploads actual completion evidence and submits the verified key before updating the program", async () => {
    const app = useTestApp();
    mocks.post.mockResolvedValueOnce({ data: { ...program, status: "SELESAI_DIKERJAKAN" } });
    await app.handleMarkComplete(program, files);
    expect(mocks.upload).toHaveBeenCalledWith(uploadUrl, expect.objectContaining({ method: "PUT", body: files[0] }));
    expect(mocks.post).toHaveBeenNthCalledWith(2, "/programs/1/progress", expect.objectContaining({ action: "complete", storageKey }));
    expect(mocks.post).toHaveBeenNthCalledWith(3, "/programs/1/complete", { foto: true, storageKey }, { idempotencyKey: expect.any(String) });
    expect(mocks.syncSaved).toHaveBeenCalledWith(expect.objectContaining({ status: "Selesai Dikerjakan" }));
  });

  it("preserves an unconfirmed operation when a rate limit delays its retry", async () => {
    const app = useTestApp();
    mocks.post.mockRejectedValueOnce(new TypeError("offline"))
      .mockRejectedValueOnce(new ApiClientError(429, { code: "RATE_LIMITED", message: "Tunggu" }))
      .mockResolvedValueOnce({ data: { program: { ...program, realisasi: 0.3, status: "SEDANG_DIKERJAKAN" } } });
    expect(await app.handleSaveProgress(input)).toBe(false);
    expect(await app.handleSaveProgress(input)).toBe(false);
    expect(await app.handleSaveProgress(input)).toBe(true);
    expect(mocks.upload).toHaveBeenCalledOnce();
    expect(mocks.post.mock.calls[4]).toEqual(mocks.post.mock.calls[2]);
  });

  it("does not complete after an upload failure", async () => {
    mocks.upload.mockResolvedValue({ ok: false, status: 503 });
    await useTestApp().handleMarkComplete(program, files);
    expect(mocks.post).toHaveBeenCalledOnce();
    expect(mocks.syncSaved).not.toHaveBeenCalled();
  });
});

type Form = React.ComponentProps<typeof ScheduleProgressForm>;
type ViewNode = ReactElement<Partial<Form> & { children?: ReactNode }>;
function elements(node: ReactNode | Promise<ReactNode>): ViewNode[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!React.isValidElement<ViewNode["props"]>(node)) return [];
  return [node, ...elements(node.props.children)];
}
function schedule(amount: string, user = operator, current = program) {
  const onSaveProgress = vi.fn().mockResolvedValue(true);
  const onMarkComplete = vi.fn();
  // Prime the controlled fields, then submit through the actual ScheduleView callbacks.
  mocks.values.set(3, input.tanggal);
  mocks.values.set(5, input.tahap);
  mocks.values.set(6, amount);
  mocks.values.set(7, input.catatan);
  mocks.values.set(8, files);
  const tree = elements(ScheduleView({
    currentUser: user, programs: [current], selectedProgramId: 1, onSelectProgramId: vi.fn(),
    onOpenScheduleModal: vi.fn(), onOpenCostModal: vi.fn(), onSaveProgress, onMarkComplete,
    onNotify: vi.fn(), onVerifyCost: vi.fn(), onBack: vi.fn(),
  }));
  const form = tree.find(node => node.type === ScheduleProgressForm)?.props;
  return { form, tree, onSaveProgress, onMarkComplete };
}

describe("schedule form", () => {
  it("shows the scheduled deadline separately from the actual WIB completion date", () => {
    const completed: Program = {
      ...program, status: "Selesai Dikerjakan", tanggalSelesai: "2027-12-31T00:00:00Z",
      histories: [{
        tanggal: "2026-12-31T17:00:00Z", status: "SELESAI_DIKERJAKAN", tahap: "Selesai", nilai: 0.3,
        satuan: "ha", penginput: "Operator", foto: false, keterangan: "Selesai",
      }],
    };
    const texts = elements(ScheduleProgramDetails({ program: completed })).map(node => node.props.children);
    expect(texts).toContain("31 Desember 2027");
    expect(texts).toContain("1 Januari 2027");
  });

  it("accepts the exact target at three decimals and clears the saved draft and photos", async () => {
    const { form, onSaveProgress } = schedule("0.2");
    form!.onSaveProgress!({ preventDefault: vi.fn() } as unknown as React.FormEvent);
    await mocks.ask.mock.calls[0][0].onConfirm();
    expect(onSaveProgress).toHaveBeenCalledWith(input);
    expect(mocks.setters[6]).toHaveBeenCalledWith("0");
    expect(mocks.setters[8]).toHaveBeenCalledWith([]);
  });

  it("blocks an amount exceeding target by 0.001", () => {
    const { form } = schedule("0.201");
    form!.onSaveProgress!({ preventDefault: vi.fn() } as unknown as React.FormEvent);
    expect(mocks.ask).not.toHaveBeenCalled();
    expect(mocks.setters[9]).toHaveBeenLastCalledWith(expect.stringContaining("melebihi target"));
  });

  it("passes newly selected files to completion", async () => {
    const final = { ...program, realisasi: 0.3 };
    const { form, onMarkComplete } = schedule("0", operator, final);
    form!.onMarkComplete!();
    await mocks.ask.mock.calls[0][0].onConfirm();
    expect(onMarkComplete).toHaveBeenCalledWith(final, files);
  });

  it("keeps Admin verification visible without operator-only controls", () => {
    const { tree, form } = schedule("0", { ...operator, role: "Admin" });
    expect(form).toBeUndefined();
    expect(tree.find(node => node.type === ScheduleVerifySections)).toBeDefined();
    expect(tree.some(node => node.props.children === "Ajukan Biaya")).toBe(false);
  });
});
