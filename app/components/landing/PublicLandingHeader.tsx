"use client";

import React from "react";
import { Landmark, RefreshCw } from "lucide-react";
import { APP_BRANDING } from "@/lib/branding";

interface PublicLandingHeaderProps {
  onOpenLogin: () => void;
  triggerRefresh: () => void;
}

export function PublicLandingHeader({
  onOpenLogin,
  triggerRefresh,
}: PublicLandingHeaderProps) {
  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-[#DCE5ED] px-[5%] py-3.5 flex flex-wrap xl:flex-nowrap items-center gap-4 xl:gap-8">
      <div className="flex items-center gap-3 min-w-0 flex-1 xl:flex-none">
        <div className="w-10 h-10 rounded-xl bg-[#1E4E8C] text-white flex items-center justify-center shrink-0 shadow-sm">
          <Landmark className="w-5 h-5" />
        </div>
        <div>
          <strong className="block text-[#143965] font-bold text-base leading-tight">
            {APP_BRANDING.name}
          </strong>
          <small className="block max-w-xs text-[#65778B] text-xs">
            {APP_BRANDING.definition}
          </small>
        </div>
      </div>

      <nav
        className="hidden xl:flex ml-auto shrink-0 items-center gap-6 whitespace-nowrap"
        aria-label="Navigasi publik"
      >
        <a
          href="#proyek"
          className="text-sm font-semibold text-[#496178] hover:text-[#1E4E8C] transition"
        >
          Proyek
        </a>
        <a
          href="#dokumentasi"
          className="text-sm font-semibold text-[#496178] hover:text-[#1E4E8C] transition"
        >
          Dokumentasi
        </a>
        <a
          href="#pencapaian"
          className="text-sm font-semibold text-[#496178] hover:text-[#1E4E8C] transition"
        >
          Pencapaian Kegiatan
        </a>
        <a
          href="#lokasi"
          className="text-sm font-semibold text-[#496178] hover:text-[#1E4E8C] transition"
        >
          Lokasi
        </a>
      </nav>

      <div className="flex items-center gap-3 shrink-0">
        <button
          onClick={triggerRefresh}
          className="p-2 rounded-lg text-[#65778B] hover:text-[#1E4E8C] transition bg-[#F5F8FB] hover:bg-[#E8EFF5]"
          title="Segarkan data"
        >
          <RefreshCw className="w-4 h-4" />
        </button>
        <button
          onClick={onOpenLogin}
          className="px-5 py-2.5 rounded-xl font-bold text-sm bg-[#1E4E8C] text-white hover:bg-[#143965] transition shadow-sm"
        >
          Login
        </button>
      </div>
    </header>
  );
}
