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

const PimpinanAchievementSection = dynamic(() =>
  import("./PimpinanAchievementSection").then(m => m.PimpinanAchievementSection)
);

export function PublicLandingSkeleton() {
  return (
    <div aria-label="Memuat data landing" aria-busy="true">
      <section className="-mt-10 sm:-mt-12 relative z-10">
        <PublicLandingContainer>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[0, 1, 2, 3].map((item) => (
              <div
                key={item}
                className="h-28 bg-white rounded-2xl border border-[#E1E9F0] animate-pulse"
              />
            ))}
          </div>
        </PublicLandingContainer>
      </section>

      <section className="py-12 sm:py-16">
        <PublicLandingContainer>
          <div className="h-24 mb-6 rounded-xl bg-[#EDF3F7] animate-pulse" />
          <div className="h-14 mb-8 rounded-xl bg-white border border-[#E1E9F0] animate-pulse" />
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {[0, 1, 2].map((item) => (
              <div
                key={item}
                className="h-56 bg-white rounded-2xl border border-[#E1E9F0] animate-pulse"
              />
            ))}
          </div>
        </PublicLandingContainer>
      </section>

      <section className="bg-[#EDF4F8] py-12 sm:py-16">
        <PublicLandingContainer>
          <div className="h-24 mb-8 rounded-xl bg-white/70 animate-pulse" />
          <div className="h-80 bg-white rounded-2xl border border-[#E1E9F0] animate-pulse" />
        </PublicLandingContainer>
      </section>

      <section className="bg-[#F5F8FB] py-12 sm:py-16">
        <PublicLandingContainer>
          <div className="h-24 mb-6 rounded-xl bg-[#EDF3F7] animate-pulse" />
          <div className="h-[28rem] bg-white rounded-2xl border border-[#E1E9F0] animate-pulse" />
        </PublicLandingContainer>
      </section>

      <section className="py-12 sm:py-16">
        <PublicLandingContainer>
          <div className="h-24 mb-8 rounded-xl bg-[#EDF3F7] animate-pulse" />
          <div className="h-[28rem] bg-white rounded-2xl border border-[#E1E9F0] animate-pulse" />
        </PublicLandingContainer>
      </section>
    </div>
  );
}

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

        {(loading || error) && (
          <>
            {error && !loading && (
              <div className="relative z-20 mx-auto max-w-7xl px-4 sm:px-6 -mt-10">
                <div className="rounded-2xl border border-[#F5C8C2] bg-white px-5 py-4 text-center shadow-sm">
                  <p className="text-[#52677D] text-sm mb-3">{error}</p>
                  <button
                    onClick={triggerRefresh}
                    className="px-4 py-2 rounded-lg text-sm bg-[#1E4E8C] text-white hover:bg-[#143965] transition"
                  >
                    Coba lagi
                  </button>
                </div>
              </div>
            )}
            <PublicLandingSkeleton />
          </>
        )}

        {!loading && !error && (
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
                  <PimpinanAchievementSection
                    programs={achievements}
                    yearFilter={landingYearFilter}
                    onYearChange={setLandingYearFilter}
                  />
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
