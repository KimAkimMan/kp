"use client";

import React from "react";
import { PublicLandingContainer } from "./PublicLandingContainer";
import { APP_BRANDING } from "@/lib/branding";

export function PublicLandingFooter() {
  return (
    <footer className="bg-[#143965] text-[#D7E7F5] py-8 border-t border-[#1E4E8C]">
      <PublicLandingContainer className="flex flex-col lg:flex-row justify-between items-start gap-4 text-left">
        <div>
          <strong className="block text-white font-bold text-base">
            {APP_BRANDING.name} - {APP_BRANDING.definition}
          </strong>
          <p className="text-xs sm:text-sm text-[#B8D0E4] mt-1">
            {APP_BRANDING.tagline} · Dinas Perumahan, Kawasan Permukiman dan Pertanahan Kabupaten
            Kuningan © 2026. Seluruh hak cipta dilindungi undang-undang.
          </p>
        </div>
        <div className="text-xs text-[#8BAFCF] lg:max-w-56 lg:shrink-0">
          Bidang Kawasan Permukiman · Kabupaten Kuningan
        </div>
      </PublicLandingContainer>
    </footer>
  );
}
