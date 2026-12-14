"use client";

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { ConfirmDialog, type Confirmation } from "./ConfirmDialog";

interface Actions {
  ask: (request: Confirmation) => void;
  registerDraft: () => () => void;
  hasDraft: () => boolean;
}

const Context = createContext<Actions | null>(null);

export function ConfirmationProvider({ children }: { children: React.ReactNode }) {
  const [request, setRequest] = useState<Confirmation | null>(null);
  const drafts = useRef(0);
  const registerDraft = useCallback(() => {
    drafts.current++;
    return () => { drafts.current--; };
  }, []);
  const hasDraft = useCallback(() => drafts.current > 0, []);
  const ask = useCallback((next: Confirmation) => setRequest(current => current ?? next), []);
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (!hasDraft()) return;
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [hasDraft]);

  return (
    <Context.Provider value={{ ask, registerDraft, hasDraft }}>
      {children}
      {request && <ConfirmDialog {...request} open onCancel={() => setRequest(null)}
        onConfirm={async reason => {
          await request.onConfirm(reason);
          setRequest(null);
        }} />}
    </Context.Provider>
  );
}

export function useConfirmation() {
  const actions = useContext(Context);
  if (!actions) throw new Error("ConfirmationProvider diperlukan");
  const { ask, hasDraft } = actions;
  const discard = (leave: () => void, dirty = hasDraft()) => {
    if (!dirty) return leave();
    ask({ title: "Buang perubahan?", message: "Perubahan yang belum disimpan akan hilang.",
      confirmLabel: "Buang Perubahan", cancelLabel: "Lanjutkan Mengedit", danger: true, onConfirm: leave });
  };
  return { ask, discard, hasDraft };
}

export function useDirtyForm(dirty: boolean) {
  const actions = useContext(Context);
  const register = actions?.registerDraft;
  useEffect(() => {
    if (dirty) return register?.();
  }, [dirty, register]);
}

// Compare controlled values with the snapshot taken when this form opened.
export function useDraft(values: unknown[], close: () => void) {
  const snapshot = JSON.stringify(values);
  const [initial] = useState(snapshot);
  const dirty = snapshot !== initial;
  useDirtyForm(dirty);
  const { discard } = useConfirmation();
  return () => discard(close, dirty);
}

export function useEscapeClose(close: (() => void) | undefined) {
  useEffect(() => {
    if (!close) return;
    const handle = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.repeat && !document.querySelector("dialog[open]")) close();
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [close]);
}
