// Sumber tunggal definisi satuan volume dan rumus target.
// Satuan dengan dimensi dihitung dari panjang/lebar/tinggi; satuan lain diisi jumlahnya.

export type VolumeDimension = "panjang" | "lebar" | "tinggi";

export interface VolumeUnitDef {
  value: string;
  label: string;
  symbol: string;
  dimensions: VolumeDimension[];
}

export const LAINNYA_UNIT = "Lainnya";

export const VOLUME_UNITS: VolumeUnitDef[] = [
  { value: "m'", label: "m' (meter lari)", symbol: "m'", dimensions: ["panjang"] },
  { value: "m2", label: "m² (meter persegi)", symbol: "m²", dimensions: ["panjang", "lebar"] },
  { value: "m3", label: "m³ (meter kubik)", symbol: "m³", dimensions: ["panjang", "lebar", "tinggi"] },
  { value: "ha", label: "ha (hektare)", symbol: "ha", dimensions: ["panjang", "lebar"] },
  { value: "Unit", label: "Unit", symbol: "unit", dimensions: [] },
  { value: "Titik", label: "Titik", symbol: "titik", dimensions: [] },
  { value: "Paket", label: "Paket (lump sum)", symbol: "paket", dimensions: [] },
  { value: LAINNYA_UNIT, label: "Lainnya (isi sendiri)", symbol: "", dimensions: [] },
];

// Satuan yang tidak ada di daftar dianggap "Lainnya" dengan nama bebas.
export const isKnownVolumeUnit = (satuan?: string | null): boolean =>
  !!satuan && satuan !== LAINNYA_UNIT && VOLUME_UNITS.some((u) => u.value === satuan);

export const getVolumeUnit = (satuan?: string | null): VolumeUnitDef | undefined =>
  VOLUME_UNITS.find((u) => u.value === satuan);

export const hasDimensions = (satuan?: string | null): boolean =>
  (getVolumeUnit(satuan)?.dimensions.length ?? 0) > 0;

export interface VolumeDimensions {
  panjang?: number | null;
  lebar?: number | null;
  tinggi?: number | null;
}

const positive = (n: number | null | undefined): n is number =>
  typeof n === "number" && Number.isFinite(n) && n > 0;

// Mengembalikan target volume, atau null bila dimensi belum lengkap / satuan tanpa dimensi.
export const computeVolume = (
  satuan: string | null | undefined,
  dims: VolumeDimensions
): number | null => {
  const { panjang, lebar, tinggi } = dims;
  switch (getVolumeUnit(satuan)?.value) {
    case "m'":
      return positive(panjang) ? panjang : null;
    case "m2":
      return positive(panjang) && positive(lebar) ? panjang * lebar : null;
    case "m3":
      return positive(panjang) && positive(lebar) && positive(tinggi)
        ? panjang * lebar * tinggi
        : null;
    case "ha":
      return positive(panjang) && positive(lebar) ? (panjang * lebar) / 10000 : null;
    default:
      return null;
  }
};

export const formatVolumeNumber = (value: number | null | undefined): string =>
  new Intl.NumberFormat("id-ID", { maximumFractionDigits: 3 }).format(Number(value) || 0);

export const volumeSymbol = (satuan: string | null | undefined): string => {
  if (!satuan) return "";
  return getVolumeUnit(satuan)?.symbol ?? satuan;
};

// "700 m²" atau "12 Titik"
export const formatVolume = (
  value: number | null | undefined,
  satuan: string | null | undefined
): string => {
  const symbol = volumeSymbol(satuan);
  const num = formatVolumeNumber(value);
  return symbol ? `${num} ${symbol}` : num;
};

// "100 m × 7 m = 700 m²" untuk satuan berdimensi; "" untuk lainnya.
export const buildVolumeFormula = (
  satuan: string | null | undefined,
  dims: VolumeDimensions,
  value?: number | null
): string => {
  const unit = getVolumeUnit(satuan);
  if (!unit || unit.dimensions.length === 0) return "";
  const parts = unit.dimensions.map((d) => {
    const v = dims[d];
    return positive(v) ? `${formatVolumeNumber(v)} m` : "?";
  });
  const result = value ?? computeVolume(satuan, dims);
  const left = parts.join(" × ");
  return result === null ? left : `${left} = ${formatVolume(result, satuan)}`;
};

// State form volume (semua string agar cocok dengan input).
export interface VolumeFormState {
  satuan: string;
  panjang: string;
  lebar: string;
  tinggi: string;
  manual: string;
}

export const emptyVolumeState: VolumeFormState = {
  satuan: "",
  panjang: "",
  lebar: "",
  tinggi: "",
  manual: "",
};

const toNumberOrNull = (raw: string): number | null => {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const n = Number(trimmed.replace(",", "."));
  return Number.isFinite(n) ? n : null;
};

export const volumeStateToDimensions = (state: VolumeFormState): VolumeDimensions => ({
  panjang: toNumberOrNull(state.panjang),
  lebar: toNumberOrNull(state.lebar),
  tinggi: toNumberOrNull(state.tinggi),
});

// Nilai target akhir dari state form; null bila belum lengkap.
export const resolveVolumeState = (state: VolumeFormState): number | null => {
  if (hasDimensions(state.satuan)) {
    return computeVolume(state.satuan, volumeStateToDimensions(state));
  }
  const manual = toNumberOrNull(state.manual);
  return manual !== null && manual > 0 ? manual : null;
};
