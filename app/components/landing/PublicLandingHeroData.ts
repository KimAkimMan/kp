export const HERO_STATIC_FALLBACKS = [
  {
    src: "/dokumentasi/hero-jalan-ancaran.jpg",
    alt: "Pembangunan jalan lingkungan di Ancaran, Kecamatan Kuningan",
    caption: "Jalan Lingkungan — Ancaran, Kec. Kuningan",
  },
  {
    src: "/dokumentasi/hero-jalan-ciporang.jpg",
    alt: "Jalan lingkungan Ciporang, Kecamatan Sindangagung",
    caption: "Jalan Lingkungan — Ciporang, Kec. Sindangagung",
  },
  {
    src: "/dokumentasi/jalan-lingkungan.jpg",
    alt: "Pembangunan jalan lingkungan Kabupaten Kuningan",
    caption: "Jalan Lingkungan — Kec. Kuningan",
  },
  {
    src: "/dokumentasi/drainase-tpt.jpg",
    alt: "Pembangunan drainase permukiman Kabupaten Kuningan",
    caption: "Drainase / TPT — Kec. Kuningan",
  },
  {
    src: "/dokumentasi/konstruksi-lainnya.jpg",
    alt: "Konstruksi tembok penahan tanah Kabupaten Kuningan",
    caption: "Konstruksi Lainnya — Kec. Kuningan",
  },
].map(slide => {
  const base = slide.src.replace("/dokumentasi/", "/dokumentasi/hero-v1/").replace(".jpg", "");
  return { ...slide, mobile: base + "-mobile.avif", desktop: base + ".avif" };
});
