"use client";

import React from "react";
import dynamic from "next/dynamic";
import { NearViewport } from "./landing/NearViewport";
import { usePublicLanding } from "./landing/usePublicLanding";
import { PublicLandingHeader } from "./landing/PublicLandingHeader";
import { PublicLandingHero } from "./landing/PublicLandingHero";
import { PublicLandingStats } from "./landing/PublicLandingStats";
import { PublicLandingProjects } from "./landing/PublicLandingProjects";
import { PublicLandingDocumentation } from "./landing/PublicLandingDocumentation";
import { PublicLandingLocation } from "./landing/PublicLandingLocation";
import { PublicLandingContainer } from "./landing/PublicLandingContainer";
import { PublicLandingFooter } from "./landing/PublicLandingFooter";

const PimpninAchievementSection = dynamic(() =>
  import("./PimpninAchievementSection").then(m => m.PimpninAchievementSection)
);

interface PublicLandingProps {
  onOpenLogin: () => void;
  onSelectProgram: (id: number) => void;
}

export const PublicLanding: React.FC<PublicLandingProps> = ({
  onOpenLogin,
  onSelectProgram,
}) => {
  const {
    landingYearFilter,
    setLandingYearFilter,
    landingCategoryFilter,
    setLandingCategoryFilter,
    loading,
    error,
    heroIndex,
    setHeroIndex,
    documentationCards,
    availableYears,
    availableCategories,
    filteredProjects,
    achievements,
    totalCount,
    summary,
    activeCount,
    doneCount,
    paguBelumDitetapkan,
    triggerRefresh,
  } = usePublicLanding({ onSelectProgram });

  return (
    <div className="w-full min-h-screen bg-[#F5F8FB]">
      <PublicLandingHeader
        onOpenLogin={onOpenLogin}
        triggerRefresh={triggerRefresh}
      />

      <main>
        <PublicLandingHero heroIndex={heroIndex} setHeroIndex={setHeroIndex} />

        {loading && !error && (
          <div className="flex flex-col items-center justify-center py-20">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#1E4E8C] mb-4"></div>
            <p className="text-[#52677D] text-sm">Memuat data kegiatan...</p>
          </div>
        )}

        {error && !loading && (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <p className="text-[#52677D] text-sm mb-3">{error}</p>
            <button
              onClick={triggerRefresh}
              className="px-4 py-2 rounded-lg text-sm bg-[#1E4E8C] text-white hover:bg-[#143965] transition"
            >
              Coba lagi
            </button>
          </div>
        )}

        {!loading && (
          <>
            <PublicLandingStats
              activeCount={activeCount}
              doneCount={doneCount}
              summary={summary}
              paguBelumDitetapkan={paguBelumDitetapkan}
            />

            <PublicLandingProjects
              filteredProjects={filteredProjects}
              totalCount={totalCount}
              availableYears={availableYears}
              availableCategories={availableCategories}
              yearFilter={landingYearFilter}
              categoryFilter={landingCategoryFilter}
              onYearChange={setLandingYearFilter}
              onCategoryChange={setLandingCategoryFilter}
              onReset={() => {
                setLandingYearFilter("");
                setLandingCategoryFilter("");
              }}
              onSelectProgram={onSelectProgram}
            />

            <PublicLandingDocumentation documentationCards={documentationCards} />

            <section id="pencapaian" className="scroll-mt-48 sm:scroll-mt-40 xl:scroll-mt-24 bg-[#F5F8FB] py-12 sm:py-16">
              <PublicLandingContainer className="space-y-6">
                <div className="mb-2">
                  <span className="text-xs font-bold tracking-widest text-[#0B716E] uppercase">
                    TRANSPARANSI KINERJA
                  </span>
                  <h2 className="text-2xl sm:text-3xl font-bold text-[#143965] mt-1 mb-2">
                    Pencapaian Kegiatan & Capaian Fisik
                  </h2>
                  <p className="text-[#52677D] text-sm sm:text-base max-w-2xl">
                    Akumulasi capaian target dan realisasi fisik per kategori kegiatan pembangunan infrastruktur permukiman secara transparan.
                  </p>
                </div>
                <NearViewport className="min-h-80">
                  <PimpninAchievementSection programs={achievements} />
                </NearViewport>
              </PublicLandingContainer>
            </section>

            <PublicLandingLocation />
          </>
        )}
      </main>
      <PublicLandingFooter />
    </div>
  );
};
