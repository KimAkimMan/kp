"use client";

import React, { useEffect, useState } from "react";
import { PublicLandingContainer } from "./PublicLandingContainer";
import { APP_BRANDING } from "@/lib/branding";
import { HERO_STATIC_FALLBACKS } from "./PublicLandingHeroData";

interface PublicLandingHeroProps {
  heroIndex: number;
  setHeroIndex: (v: number) => void;
}

export function PublicLandingHero({
  heroIndex,
  setHeroIndex,
}: PublicLandingHeroProps) {
  const heroSlides = HERO_STATIC_FALLBACKS;

  const [prepared, setPrepared] = useState<number | null>(null);
  useEffect(() => {
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (heroSlides.length < 2) return;

    let timeout: number | undefined;
    let prepare: number | undefined;
    const scheduleSlide = () => {
      window.clearTimeout(timeout);
      window.clearTimeout(prepare);
      if (!reducedMotion.matches) {
        prepare = window.setTimeout(() => setPrepared((heroIndex + 1) % heroSlides.length), 2500);
        timeout = window.setTimeout(() => {
          setHeroIndex((heroIndex + 1) % heroSlides.length);
        }, 5000);
      }
    };
    scheduleSlide();
    reducedMotion.addEventListener("change", scheduleSlide);
    return () => {
      window.clearTimeout(timeout);
      window.clearTimeout(prepare);
      reducedMotion.removeEventListener("change", scheduleSlide);
    };
  }, [heroIndex, heroSlides.length, setHeroIndex]);

  if (heroSlides.length === 0) {
    return (
      <section className="relative text-white overflow-hidden" style={{ minHeight: "420px" }}>
        <div className="absolute inset-0" style={{
          background: "linear-gradient(to right, rgba(14,38,70,0.82) 0%, rgba(14,38,70,0.60) 55%, rgba(14,38,70,0.25) 100%)",
        }} />
        <PublicLandingContainer className="relative z-10 py-20 md:py-24">
          <div className="max-w-2xl">
            <span className="inline-block text-xs font-bold tracking-widest text-[#BFE3E1] uppercase mb-3">
              {APP_BRANDING.name}
            </span>
            <h1 className="text-3xl sm:text-4xl font-extrabold leading-tight text-white mb-4">
              {APP_BRANDING.definition}
            </h1>
            <p className="text-lg font-semibold text-[#E2F0FD] mb-3">
              &ldquo;{APP_BRANDING.tagline}&rdquo;
            </p>
            <p className="text-base sm:text-lg text-[#E0EDF7] leading-relaxed max-w-2xl mx-auto">
              {APP_BRANDING.description}
            </p>
          </div>
        </PublicLandingContainer>
      </section>
    );
  }

  return (
    <>
      <link
        rel="preload"
        as="image"
        type="image/avif"
        href={heroSlides[heroIndex].desktop}
        fetchPriority="high"
      />
      <section
        className="relative text-white overflow-hidden"
        style={{ minHeight: "420px" }}
        aria-roledescription="karusel"
        aria-label="Dokumentasi kegiatan PSU"
      >
      {heroSlides.map((slide, i) => (
        i === heroIndex || i === prepared || (prepared !== null && i === (heroIndex + heroSlides.length - 1) % heroSlides.length && prepared === heroIndex)
      ) && (
        <div
          key={i}
          aria-hidden={i !== heroIndex}
          className="absolute inset-0 transition-opacity duration-1000 motion-reduce:transition-none"
          style={{ opacity: i === heroIndex ? 1 : 0 }}
        >
          <picture>
            <source type="image/avif" media="(max-width: 639px)" srcSet={slide.mobile} />
            <source type="image/avif" srcSet={slide.desktop} />
            <img
              src={slide.src}
              alt={slide.alt}
              width={1024}
              height={768}
              className="w-full h-full object-cover"
              fetchPriority={i === heroIndex ? "high" : "low"}
            />
          </picture>
        </div>
      ))}

      <div className="absolute inset-0" style={{
        background: "linear-gradient(to right, rgba(14,38,70,0.82) 0%, rgba(14,38,70,0.60) 55%, rgba(14,38,70,0.25) 100%)",
      }} />

      <PublicLandingContainer className="relative z-10 pt-16 pb-28 md:pt-20 md:pb-24">
        <div className="max-w-2xl">
          <span className="inline-block text-xs font-bold tracking-widest text-[#BFE3E1] uppercase mb-3">
            {APP_BRANDING.name}
          </span>
          <h1 className="text-3xl sm:text-4xl md:text-5xl font-extrabold leading-tight text-white mb-4">
            {APP_BRANDING.definition}
          </h1>
          <p className="text-lg sm:text-xl font-semibold text-[#E2F0FD] mb-3">
            &ldquo;{APP_BRANDING.tagline}&rdquo;
          </p>
          <p className="text-base sm:text-lg text-[#E0EDF7] leading-relaxed max-w-2xl">
            {APP_BRANDING.description}
          </p>
        </div>
      </PublicLandingContainer>

      <div className="absolute bottom-16 inset-x-0 z-10">
        <PublicLandingContainer>
          <span className="text-[11px] text-white bg-black/60 px-2.5 py-1 rounded-full backdrop-blur-sm">
            {heroSlides[heroIndex].caption}
          </span>
        </PublicLandingContainer>
      </div>
      </section>
    </>
  );
}
