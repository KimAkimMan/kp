"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { adviceApi, ApiClientError, programApi, surveyApi, userApi } from "@/lib/api";
import type { FieldSurvey, Program, User } from "../types";
import { readSessionUser } from "../utils/session";
import {
  mapApiAdviceToAdvice,
  mapApiProgramToProgram,
  mapApiSurveyToSurvey,
  mapApiUserToUser,
} from "../utils/api-mappers";

const REFRESH_INTERVAL = 30_000;

async function allPages<T>(load: (params: { page: number; pageSize: number }) => Promise<{
  data: T[];
  meta: { totalPages: number };
}>) {
  const items: T[] = [];
  let totalPages = 1;
  for (let page = 1; page <= totalPages; page++) {
    const response = await load({ page, pageSize: 100 });
    items.push(...response.data);
    totalPages = response.meta.totalPages;
  }
  return items;
}

const loadPrograms = async () => (await allPages(programApi.list)).map(mapApiProgramToProgram);
const loadSurveys = async () => (await allPages(surveyApi.list)).map(mapApiSurveyToSurvey);
const loadAdvice = async () => (await allPages(adviceApi.list)).map(mapApiAdviceToAdvice);
const loadUsers = async () => (await allPages(userApi.list)).map(mapApiUserToUser);

// A slow background read must not overwrite a newer read after a mutation.
function useList<T extends { id: number | string }>(load: () => Promise<T[]>) {
  const [items, setItems] = useState<T[]>([]);
  const sequence = useRef(0);
  const refresh = useCallback(async (canApply?: () => boolean) => {
    const request = ++sequence.current;
    const next = await load();
    if (request !== sequence.current || (canApply && !canApply())) return;
    // Preserve references on unchanged polls, including histories used to load photos.
    setItems((previous) => JSON.stringify(previous) === JSON.stringify(next) ? previous : next);
  }, [load]);
  const removeById = useCallback((id: T["id"]) => {
    // A response started before the deletion can still contain this row.
    ++sequence.current;
    setItems(previous => previous.filter(item => item.id !== id));
  }, []);
  const upsert = useCallback((item: T) => {
    ++sequence.current;
    setItems(previous => [item, ...previous.filter(row => row.id !== item.id)]);
  }, []);
  return { items, refresh, removeById, upsert };
}

export interface WorkspaceSession {
  currentUser: User;
  onSessionChange: (user: User | null) => void;
  hasDraft: () => boolean;
}

export function useAppData({ currentUser, onSessionChange, hasDraft }: WorkspaceSession) {
  const { items: users, refresh: refreshUsers } = useList(loadUsers);
  const { items: programs, refresh: refreshPrograms, upsert: upsertProgram } = useList(loadPrograms);
  const { items: adviceRecords, refresh: refreshAdvice, removeById: removeAdviceFromList } = useList(loadAdvice);
  const { items: surveys, refresh: refreshSurveys, upsert: upsertSurvey } = useList(loadSurveys);
  const [status, setStatus] = useState<"loading" | "current" | "failed">("loading");
  const pending = useRef<{ promise: Promise<void>; manual: boolean } | null>(null);
  const active = useRef(false);

  // Keep the committed row even if the list cannot be reloaded after the write.
  const refreshAfterSave = useCallback(async (refresh: () => Promise<void>) => {
    try {
      await refresh();
    } catch (error) {
      if (!active.current) return;
      if (error instanceof ApiClientError && error.status === 401) onSessionChange(null);
      else setStatus("failed");
    }
  }, [onSessionChange]);

  const syncSavedProgram = useCallback((program: Program) => {
    upsertProgram(program);
    return refreshAfterSave(refreshPrograms);
  }, [refreshAfterSave, refreshPrograms, upsertProgram]);

  const syncSavedSurvey = useCallback((survey: FieldSurvey) => {
    upsertSurvey(survey);
    return refreshAfterSave(refreshSurveys);
  }, [refreshAfterSave, refreshSurveys, upsertSurvey]);

  const refreshAll = useCallback((mode: "initial" | "manual" | "background" = "manual") => {
    const previous = pending.current;
    if (previous && (mode !== "manual" || previous.manual)) return previous.promise;
    const run = async () => {
      // A poll may have read the draft before the operator submitted it. Wait for
      // its GET to settle so the API client starts a fresh read for the Admin.
      if (previous) {
        await previous.promise;
        if (!active.current) return;
      }
      if (mode === "manual") setStatus("loading");
      try {
        const canApply = mode === "background"
          ? () => active.current && !document.hidden && !hasDraft()
          : undefined;
        // The initial user was just validated by login or /auth/me.
        if (mode !== "initial") {
          const user = await readSessionUser();
          if (!active.current) return;
          if (!user || user.id !== currentUser.id || user.role !== currentUser.role) {
            onSessionChange(user);
            return;
          }
          if (canApply && !canApply()) return;
          if (user.nama !== currentUser.nama || user.email !== currentUser.email) onSessionChange(user);
        }

        const results = await Promise.allSettled([
          refreshPrograms(canApply), refreshSurveys(canApply), refreshAdvice(canApply),
          ...(currentUser.role === "Admin" ? [refreshUsers(canApply)] : []),
        ]);
        const failures = results.filter((result) => result.status === "rejected");
        const expired = failures.find(({ reason }) => reason instanceof ApiClientError && reason.status === 401);
        if (expired) throw expired.reason;
        if (failures.length) throw failures[0].reason;
        if (active.current) setStatus("current");
      } catch (error) {
        if (!active.current) return;
        if (error instanceof ApiClientError && error.status === 401) {
          onSessionChange(null);
        } else {
          setStatus("failed");
        }
      }
    };
    const promise = run().finally(() => {
      if (pending.current?.promise === promise) pending.current = null;
    });
    pending.current = { promise, manual: mode === "manual" };
    return promise;
  }, [currentUser, hasDraft, onSessionChange, refreshAdvice, refreshPrograms, refreshSurveys, refreshUsers]);

  useEffect(() => {
    active.current = true;
    void refreshAll("initial");
    const sync = () => {
      if (!document.hidden && navigator.onLine) void refreshAll("background");
    };
    const timer = window.setInterval(sync, REFRESH_INTERVAL);
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("focus", sync);
    window.addEventListener("online", sync);
    return () => {
      active.current = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("focus", sync);
      window.removeEventListener("online", sync);
    };
  }, [refreshAll]);

  return {
    users, programs, adviceRecords, surveys,
    isRefreshing: status === "loading",
    refreshFailed: status === "failed",
    refreshAll, refreshPrograms, syncSavedProgram, refreshSurveys, syncSavedSurvey, refreshAdvice, refreshUsers, removeAdviceFromList,
  };
}
