import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@/lib/api/client";
import { readSessionUser } from "@/app/utils/session";
import { useAppData } from "@/app/hooks/useAppData";
import { isAdviceForOperator } from "@/app/utils/helpers";
import { mapApiProgramToProgram, mapApiSurveyToSurvey } from "@/app/utils/api-mappers";
import type { AdviceRecord, User } from "@/app/types";

const api = vi.hoisted(() => ({
  me: vi.fn(), programs: vi.fn(), surveys: vi.fn(), advice: vi.fn(), users: vi.fn(),
}));
vi.mock("@/lib/api", async () => ({
  ApiClientError: (await import("@/lib/api/client")).ApiClientError,
  authApi: { me: api.me }, programApi: { list: api.programs }, surveyApi: { list: api.surveys },
  adviceApi: { list: api.advice }, userApi: { list: api.users },
}));

// Run the effect against real EventTargets and a fake clock without a browser or database.
const hooks = vi.hoisted(() => ({
  cleanup: undefined as (() => void) | undefined,
  writes: [] as unknown[],
}));
vi.mock("react", () => ({
  useEffect: (effect: () => () => void) => { hooks.cleanup = effect(); },
  useRef: (current: unknown) => ({ current }),
  useCallback: (callback: unknown) => callback,
  useState: (value: unknown) => [value, (update: unknown) => {
    value = typeof update === "function" ? update(value) : update;
    hooks.writes.push(value);
  }],
}));

const account = { id: 7, nama: "Operator", email: "operator@example.test", role: "OPERATOR" };
const user: User = { ...account, role: "Operator" };
const unauthorized = () => new ApiClientError(401, { code: "UNAUTHENTICATED", message: "Sesi berakhir" });
const page = (data: unknown[] = [], totalPages = 1) => ({ data, meta: { totalPages } });
const onSessionChange = vi.fn();
const hasDraft = vi.fn(() => false);
let tab: EventTarget & { hidden: boolean };

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetAllMocks();
  hooks.writes = [];
  tab = Object.assign(new EventTarget(), { hidden: false });
  vi.stubGlobal("document", tab);
  vi.stubGlobal("window", Object.assign(new EventTarget(), { setInterval, clearInterval }));
  vi.stubGlobal("navigator", { onLine: true });
  api.me.mockResolvedValue({ data: account });
  for (const load of [api.programs, api.surveys, api.advice, api.users]) load.mockResolvedValue(page());
});

afterEach(() => {
  hooks.cleanup?.();
  hooks.cleanup = undefined;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function useTestData(currentUser = user) {
  const state = useAppData({ currentUser, hasDraft, onSessionChange });
  return vi.advanceTimersByTimeAsync(0).then(() => state);
}

describe("session restoration", () => {
  it.each([["ADMIN", "Admin"], ["OPERATOR", "Operator"], ["PIMPINAN", "Pimpinan"]])(
    "accepts the user returned directly in data for %s", async (role, label) => {
      api.me.mockResolvedValue({ data: { ...account, role, sessionId: "ignored" } });
      await expect(readSessionUser()).resolves.toEqual({ ...user, role: label });
    },
  );

  it("only treats a rejected session as signed out", async () => {
    api.me.mockRejectedValueOnce(unauthorized()).mockRejectedValueOnce(new TypeError("offline"))
      .mockResolvedValueOnce({ data: {} });
    await expect(readSessionUser()).resolves.toBeNull();
    await expect(readSessionUser()).rejects.toThrow("offline");
    await expect(readSessionUser()).rejects.toThrow("Data sesi");
  });
});

describe("shared data across roles", () => {
  it("loads pages once at mount, polls only while visible and coalesces focus events", async () => {
    api.programs.mockResolvedValueOnce(page([{ id: 1 }], 2)).mockResolvedValueOnce(page([{ id: 2 }], 2));
    await useTestData();
    expect(api.programs).toHaveBeenNthCalledWith(2, { page: 2, pageSize: 100 });
    expect(api.users).not.toHaveBeenCalled();
    expect(api.me).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(api.advice).toHaveBeenCalledTimes(2);
    tab.hidden = true;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(api.me).toHaveBeenCalledOnce();
    tab.hidden = false;
    tab.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("focus"));
    await vi.advanceTimersByTimeAsync(0);
    expect(api.me).toHaveBeenCalledTimes(2);
    expect(api.surveys).toHaveBeenCalledTimes(3);
    hooks.cleanup?.();
    window.dispatchEvent(new Event("online"));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(api.me).toHaveBeenCalledTimes(2);
  });

  it("refreshes the admin user list only until the server changes their role", async () => {
    await useTestData({ ...user, role: "Admin" });
    expect(api.users).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(onSessionChange).toHaveBeenCalledWith(user);
    expect(api.users).toHaveBeenCalledOnce();
    expect(api.programs).toHaveBeenCalledOnce();
  });

  it("fetches the newly submitted draft when Admin refreshes during an older poll", async () => {
    const draft = { id: "srv-1", status: "DRAFT" };
    api.me.mockResolvedValue({ data: { ...account, role: "ADMIN" } });
    api.surveys.mockResolvedValueOnce(page([draft]));
    const state = await useTestData({ ...user, role: "Admin" });
    let finishPoll!: (value: unknown) => void;
    api.surveys.mockImplementationOnce(() => new Promise(resolve => { finishPoll = resolve; }));
    await vi.advanceTimersByTimeAsync(30_000);

    api.surveys.mockResolvedValueOnce(page([{ ...draft, status: "SELESAI_SURVEY" }]));
    const manual = state.refreshAll();
    const repeated = state.refreshAll();
    window.dispatchEvent(new Event("focus"));
    finishPoll(page([draft]));
    await Promise.all([manual, repeated]);

    expect(api.surveys).toHaveBeenCalledTimes(3);
    expect(hooks.writes.flat().filter(row => (row as { id?: string })?.id === draft.id).at(-1))
      .toMatchObject({ id: draft.id, workflowStatus: "SELESAI_SURVEY" });
  });

  it("defers list updates during editing and resumes when back online", async () => {
    await useTestData();
    hasDraft.mockReturnValue(true);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(api.me).toHaveBeenCalledOnce();
    expect(api.programs).toHaveBeenCalledOnce();
    hasDraft.mockReturnValue(false);
    window.dispatchEvent(new Event("online"));
    await vi.advanceTimersByTimeAsync(0);
    expect(api.programs).toHaveBeenCalledTimes(2);
  });

  it("ignores a delayed read if the user began editing during a sync", async () => {
    await useTestData();
    hooks.writes = [];
    let finish!: (value: unknown) => void;
    api.programs.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    await vi.advanceTimersByTimeAsync(30_000);
    hasDraft.mockReturnValue(true);
    finish(page([{ id: 42 }]));
    await vi.advanceTimersByTimeAsync(0);
    expect(hooks.writes.flat()).not.toContainEqual(expect.objectContaining({ id: 42 }));
  });

  it("does not overwrite a newer save when an earlier poll finishes last", async () => {
    const state = await useTestData();
    let finish!: (value: unknown) => void;
    api.programs.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    await vi.advanceTimersByTimeAsync(30_000);
    api.programs.mockResolvedValueOnce(page([{ id: 7, nama: "Data terbaru" }]));
    await state.refreshPrograms();
    finish(page([{ id: 7, nama: "Data lama" }]));
    await vi.advanceTimersByTimeAsync(0);
    expect(hooks.writes.flat()).toContainEqual(expect.objectContaining({ nama: "Data terbaru" }));
    expect(hooks.writes.flat()).not.toContainEqual(expect.objectContaining({ nama: "Data lama" }));
  });

  it("keeps the program from a successful POST when refresh fails and a stale poll resolves", async () => {
    const row = { id: 1, realisasi: 0, target: 100 };
    api.programs.mockResolvedValueOnce(page([row, { id: 2 }]));
    const state = await useTestData();
    let finish!: (value: unknown) => void;
    api.programs.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const pending = state.refreshPrograms();
    hooks.writes = [];
    api.programs.mockRejectedValueOnce(new TypeError("offline"));
    const saved = mapApiProgramToProgram({ ...row, realisasi: 20, histories: [{ id: 3, nilai: 20 }] });
    await expect(state.syncSavedProgram(saved)).resolves.toBeUndefined();
    finish(page([row]));
    await pending;
    expect(hooks.writes).toEqual([[saved, expect.objectContaining({ id: 2 })], "failed"]);
  });

  it("keeps a submitted survey when a stale draft arrives after a failed reload", async () => {
    const draft = { id: "srv-1", status: "DRAFT" };
    api.surveys.mockResolvedValueOnce(page([draft, { id: "srv-2", status: "DRAFT" }]));
    const state = await useTestData();
    let finish!: (value: unknown) => void;
    api.surveys.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const pending = state.refreshSurveys();
    hooks.writes = [];
    api.surveys.mockRejectedValueOnce(new TypeError("offline"));
    const saved = mapApiSurveyToSurvey({ id: draft.id, status: "SELESAI_SURVEY" });
    await state.syncSavedSurvey(saved);
    finish(page([draft]));
    await pending;
    expect(hooks.writes).toEqual([[saved, expect.objectContaining({ id: "srv-2" })], "failed"]);
  });

  it("drops just the deleted advice and ignores a late poll containing its old copy", async () => {
    const previous = page([{ id: "keep" }, { id: "delete" }]);
    api.advice.mockResolvedValueOnce(previous);
    const state = await useTestData({ ...user, role: "Pimpinan" });
    let finish!: (value: unknown) => void;
    api.advice.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const pending = state.refreshAdvice();
    hooks.writes = [];
    state.removeAdviceFromList("delete");
    finish(previous);
    await pending;
    expect(hooks.writes).toEqual([[expect.objectContaining({ id: "keep" })]]);
  });

  it("preserves data on a network error and returns to login on session expiry", async () => {
    await useTestData();
    api.me.mockRejectedValueOnce(new TypeError("offline")).mockRejectedValueOnce(unauthorized());
    await vi.advanceTimersByTimeAsync(30_000);
    expect(onSessionChange).not.toHaveBeenCalled();
    expect(hooks.writes.at(-1)).toBe("failed");
    await vi.advanceTimersByTimeAsync(30_000);
    expect(onSessionChange).toHaveBeenCalledWith(null);
  });

  it("keeps other lists usable on partial failure and handles a 401 between reads", async () => {
    api.programs.mockRejectedValueOnce(new Error("offline"));
    api.advice.mockResolvedValueOnce(page([{ id: "advice-1" }]));
    const state = await useTestData();
    expect(hooks.writes.flat()).toContainEqual(expect.objectContaining({ id: "advice-1" }));
    expect(hooks.writes.at(-1)).toBe("failed");
    api.surveys.mockRejectedValueOnce(unauthorized());
    await state.refreshAll();
    expect(onSessionChange).toHaveBeenCalledWith(null);
  });

  it("uses the recipient id when an operator has changed their name", () => {
    expect(isAdviceForOperator({ operatorId: 7, operatorPenerima: "Nama lama" } as AdviceRecord, user)).toBe(true);
    expect(isAdviceForOperator({ operatorId: 8, operatorPenerima: user.nama } as AdviceRecord, user)).toBe(false);
  });
});
