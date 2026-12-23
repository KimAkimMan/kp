import { computeVolume, getVolumeUnit, LAINNYA_UNIT } from "@/app/utils/volume";
import { canonicalUnit, roundVolume } from "../programs/program-volume";

// Both browser numbers and Prisma Decimal values must use the precision of FieldSurvey.
type Measurement = number | { toString(): string } | null;
type SurveyMeasurements = {
  satuan?: string | null;
  panjang?: Measurement;
  lebar?: Measurement;
  tinggi?: Measurement;
  luasVolume?: Measurement;
};

function rounded(value: Measurement | undefined) {
  if (value == null) return null;
  const n = roundVolume(Number(value));
  return Number.isFinite(n) && n < 1e12 ? n : null;
}

export function surveyMeasurements(input: SurveyMeasurements) {
  const satuan = canonicalUnit(input.satuan ?? "");
  const dimensions = getVolumeUnit(satuan)?.dimensions ?? [];
  const sizes = {
    panjang: dimensions.includes("panjang") ? rounded(input.panjang) : null,
    lebar: dimensions.includes("lebar") ? rounded(input.lebar) : null,
    tinggi: dimensions.includes("tinggi") ? rounded(input.tinggi) : null,
  };
  const amount = rounded(dimensions.length ? computeVolume(satuan, sizes) : input.luasVolume);
  const luasVolume = satuan && satuan !== LAINNYA_UNIT && amount != null && amount > 0 ? amount : null;
  return { satuan, ...sizes, luasVolume };
}

export const missingMeasurements = "Lengkapi satuan dan ukuran atau jumlah positif sesuai satuan sebelum mengajukan survey.";
