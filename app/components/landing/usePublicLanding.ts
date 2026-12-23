"use client";

import { useCallback, useEffect, useState } from "react";
import {
  programApi,
  type DocumentationPhoto,
  type PublicAchievement,
  type PublicProgram,
  type PublicProgramSummary,
} from "@/lib/api";
import { mapPublicProgramToProgram } from "../../utils/api-mappers";
import { PROGRAM_STATUS_LABELS } from "../../utils/api-mappers";
import { Program } from "../../types";

export interface UsePublicLandingReturn {
  landingYearFilter: string;
  setLandingYearFilter: (v: string) => void;
  landingCategoryFilter: string;
  setLandingCategoryFilter: (v: string) => void;
  programs: PublicProgram[];
  loading: boolean;
  error: string | null;
  refreshKey: number;
  setRefreshKey: (v: number) => void;
  heroIndex: number;
  setHeroIndex: (v: number) => void;
  documentationPhotos: DocumentationPhoto[];
  displayPrograms: Program[];
  documentationCards: Array<{
    key: string | number;
    src: string;
    alt: string;
    title: string;
    location: string;
    year: string;
    status: string;
    badgeClass: string;
    onClick: (() => void) | undefined;
  }>;
  availableYears: string[];
  availableCategories: string[];
  filteredProjects: Program[];
  achievements: PublicAchievement[];
  totalCount: number;
  summary: { pagu: number; penggunaan: number };
  activeCount: number;
  doneCount: number;
  paguBelumDitetapkan: boolean;
  triggerRefresh: () => void;
}


export function usePublicLanding({
  onSelectProgram,
}: {
  onSelectProgram: (id: number) => void;
}): UsePublicLandingReturn {
  const [landingYearFilter, setLandingYearFilter] = useState("");
  const [landingCategoryFilter, setLandingCategoryFilter] = useState("");
  const [programs, setPrograms] = useState<PublicProgram[]>([]);
  const [stats, setStats] = useState<PublicProgramSummary | null>(null);
  const [achievements, setAchievements] = useState<PublicAchievement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [heroIndex, setHeroIndex] = useState(0);
  const [documentationPhotos, setDocumentationPhotos] = useState<
    DocumentationPhoto[]
  >([]);

  const displayPrograms = programs.map(mapPublicProgramToProgram);

  const documentationCards =
    documentationPhotos.length > 0
      ? documentationPhotos.slice(0, 6).map((photo) => {
          const programStatus = photo.program?.status;
          const statusLabel =
            programStatus &&
            programStatus in PROGRAM_STATUS_LABELS
              ? PROGRAM_STATUS_LABELS[
                  programStatus as keyof typeof PROGRAM_STATUS_LABELS
                ]
              : "Belum Dikerjakan";
          const badgeClass =
            statusLabel === "Selesai Dikerjakan"
              ? "selesai"
              : statusLabel === "Sedang Dikerjakan"
              ? "sedang"
              : "belum";
          const prog = photo.program;
          return {
            key: photo.id,
            src: photo.imageUrl,
            alt: photo.caption ?? prog?.nama ?? "Foto dokumentasi kegiatan",
            title: prog?.nama ?? "Dokumentasi kegiatan",
            location: prog?.lokasi ?? "Kabupaten Kuningan",
            year: new Date(photo.createdAt).getFullYear().toString(),
            status: statusLabel,
            badgeClass,
            onClick: prog != null ? () => onSelectProgram(prog.id) : undefined,
          };
        })
      : [];

  useEffect(() => {
    let active = true;
    let pending = false;
    const filters = {
      tahun: landingYearFilter || undefined,
      kategori: landingCategoryFilter || undefined,
    };
    const loadLanding = async (background = false) => {
      if (pending) return;
      pending = true;
      if (!background) {
        setLoading(true);
        setError(null);
      }
      try {
        const [list, summary, achievementRows] = await Promise.all([
          programApi.public({ page: 1, pageSize: 6, ...filters }),
          programApi.publicSummary(filters),
          programApi.publicAchievements(),
        ]);
        if (!active) return;
        setError(null);
        setPrograms(list.data);
        setStats(summary.data);
        // Keep all years in the category so the chart can offer the other years.
        setAchievements(achievementRows.data.filter(
          (row) => !landingCategoryFilter || row.kategori === landingCategoryFilter,
        ));
      } catch (err) {
        if (!active) return;
        if (!background) setError("Gagal memuat data kegiatan dari server.");
        console.error(err);
      } finally {
        pending = false;
        if (active) setLoading(false);
      }
    };
    void loadLanding();
    const interval = setInterval(() => void loadLanding(true), 30000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [landingYearFilter, landingCategoryFilter, refreshKey]);

  const fetchDocumentationPhotos = useCallback(async () => {
    try {
      const { data } = await programApi.documentation();
      setDocumentationPhotos(data ?? []);
    } catch (err) {
      console.error("Gagal memuat foto dokumentasi:", err);
    }
  }, []);

  useEffect(() => {
    const loadDocumentation = async () => {
      await fetchDocumentationPhotos();
    };
    void loadDocumentation();
    const interval = setInterval(() => void loadDocumentation(), 30000);
    return () => clearInterval(interval);
  }, [fetchDocumentationPhotos, refreshKey]);

  const triggerRefresh = () => {
    setRefreshKey((k) => k + 1);
  };

  const availableYears = Array.from(
    new Set(stats?.years ?? []),
  ).sort((a, b) => b.localeCompare(a));

  return {
    landingYearFilter,
    setLandingYearFilter,
    landingCategoryFilter,
    setLandingCategoryFilter,
    programs,
    loading,
    error,
    refreshKey,
    setRefreshKey,
    heroIndex,
    setHeroIndex,
    documentationPhotos,
    displayPrograms,
    documentationCards,
    availableYears,
    availableCategories: stats?.categories ?? [],
    filteredProjects: displayPrograms,
    achievements,
    totalCount: stats?.total ?? 0,
    summary: {
      pagu: stats?.totalPagu ?? 0,
      penggunaan: stats?.totalPenggunaan ?? 0,
    },
    activeCount: stats?.activeCount ?? 0,
    doneCount: stats?.doneCount ?? 0,
    paguBelumDitetapkan: stats?.paguBelumDitetapkan ?? false,
    triggerRefresh,
  };
}
