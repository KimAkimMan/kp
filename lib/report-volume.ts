import { cumulativeVolume } from "@/modules/programs/program-volume";

export type UnitVolume = {
  satuan: string;
  target: number;
  realisasi: number;
};

// Use explicit aliases only. A custom unit such as "kilometer persegi" is not a length.
const symbols = new Map<string, string>([
  ["km", "km"], ["kilometer", "km"], ["kilometer (km)", "km"], ["km (kilometer)", "km"],
  ["m&#039;", "m'"], ["m'", "m'"], ["m", "m'"], ["meter", "m'"], ["meter lari", "m'"],
  ["m' (meter lari)", "m'"], ["meter lari (m')", "m'"], ["meter (m)", "m'"],
  ["m2", "m2"], ["m²", "m2"], ["meter persegi", "m2"], ["m² (meter persegi)", "m2"],
  ["meter persegi (m²)", "m2"], ["meter persegi (m2)", "m2"],
  ["m3", "m3"], ["m³", "m3"], ["meter kubik", "m3"], ["m³ (meter kubik)", "m3"],
  ["meter kubik (m³)", "m3"], ["meter kubik (m3)", "m3"],
  ["ha", "ha"], ["hektar", "ha"], ["hektare", "ha"], ["ha (hektare)", "ha"],
  ["hektar (ha)", "ha"], ["hektare (ha)", "ha"],
  ["unit", "Unit"], ["titik", "Titik"], ["paket", "Paket"], ["paket (lump sum)", "Paket"],
]);

export function formatUnitSymbol(unit?: string | null): string {
  const raw = unit?.trim() ?? "";
  return symbols.get(raw.toLowerCase()) ?? raw;
}

// Only combine measurements after converting them into the same unit.
export function sumVolumesByUnit(rows: readonly UnitVolume[]): UnitVolume[] {
  const groups = new Map<string, UnitVolume>();
  for (const row of rows) {
    const symbol = formatUnitSymbol(row.satuan);
    const satuan = symbol === "km" ? "m'" : symbol || "Satuan tidak ditentukan";
    const factor = symbol === "km" ? 1000 : 1;
    const group = groups.get(satuan) ?? { satuan, target: 0, realisasi: 0 };
    group.target = cumulativeVolume(group.target, row.target * factor);
    group.realisasi = cumulativeVolume(group.realisasi, row.realisasi * factor);
    groups.set(satuan, group);
  }
  return Array.from(groups.values());
}
