"use client";

import React from "react";
import dynamic from "next/dynamic";
import { PublicLandingContainer } from "./PublicLandingContainer";
import { ExternalLink } from "lucide-react";
import { NearViewport } from "./NearViewport";

const LeafletMap = dynamic(
  () => import("../LeafletMap").then((module) => module.LeafletMap),
  {
    ssr: false,
    loading: () => (
      <div
        className="w-full h-full rounded-xl bg-[#E8F0F5] animate-pulse"
        role="status"
        aria-label="Memuat peta lokasi"
      />
    ),
  },
);

export function PublicLandingLocation() {
  return (
    <section id="lokasi" className="scroll-mt-48 sm:scroll-mt-40 xl:scroll-mt-24 py-12 sm:py-16">
      <PublicLandingContainer>
        <div className="mb-8">
          <span className="text-xs font-bold tracking-widest text-[#0B716E] uppercase">
            AREA PEMANTAUAN
          </span>
          <h2 className="text-2xl sm:text-3xl font-bold text-[#143965] mt-1 mb-2">
            Lokasi Kami
          </h2>
          <p className="text-[#52677D] text-sm sm:text-base max-w-2xl">
            Kantor kami berlokasi di Dinas Perumahan, Kawasan Permukiman dan
            Pertanahan Kabupaten Kuningan, Jawa Barat.
          </p>
        </div>

        <div className="bg-white border border-[#E1E9F0] rounded-2xl p-4 sm:p-8 shadow-sm">
          <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 mb-6">
            <div>
              <h3 className="text-lg sm:text-xl font-bold text-[#143965]">
                Disperkimtan Kabupaten Kuningan, Jawa Barat
              </h3>
              <p className="text-sm text-[#52677D] mt-1">
                Jl. RE. Martadinata No. 528 Ancaran, Kertawangunan, Kec.
                Sindangagung, Kabupaten Kuningan, Jawa Barat 45513
              </p>
            </div>
            <a
              href="https://www.google.com/maps/search/?api=1&query=-6.974314,108.523853(Dinas+Perumahan+Kawasan+Permukiman+dan+Pertanahan+Kuningan)"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-sm bg-[#1E4E8C] text-white hover:bg-[#143965] transition shrink-0"
            >
              Buka di Maps <ExternalLink className="w-4 h-4" />
            </a>
          </div>

          <NearViewport className="public-landing-map-frame">
            <LeafletMap />
          </NearViewport>
        </div>
      </PublicLandingContainer>
    </section>
  );
}
