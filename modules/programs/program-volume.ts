export function canonicalUnit(unit: string) {
  const key = unit.trim();
  return ({ m: "m'", "m²": "m2", "m³": "m3" } as Record<string, string>)[key] ?? key;
}

// Both target and progress use DECIMAL(15,3). Round each increment before summing.
export function roundVolume(value: number) {
  return Math.round((value + Number.EPSILON) * 1000) / 1000;
}

export function cumulativeVolume(current: number, increment: number) {
  return roundVolume(roundVolume(current) + roundVolume(increment));
}
