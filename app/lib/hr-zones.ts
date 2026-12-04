/**
 * Heart-rate zones the runner entered themselves, e.g. copied from Garmin
 * Connect. `from[i]` is the lowest bpm of zone i+1; `max` is the top of zone 5.
 */
export interface HrZones {
  from: [number, number, number, number, number];
  max: number;
}

export const ZONE_COUNT = 5;

/** Zone 1–5 for a heart rate, or 0 when it's below zone 1. */
export function zoneOf(hr: number, zones: HrZones): number {
  let z = 0;
  zones.from.forEach((f, i) => {
    if (hr >= f) z = i + 1;
  });
  return z;
}

/** A problem with the entered values, or null when they make sense. */
export function zonesProblem(from: number[], max: number): string | null {
  if (from.length !== ZONE_COUNT || [...from, max].some((v) => !Number.isFinite(v) || v <= 0))
    return "Fill in every field with a heart rate in bpm.";
  if ([...from, max].some((v) => v < 30 || v > 250)) return "Heart rates should be between 30 and 250 bpm.";
  const all = [...from, max];
  for (let i = 1; i < all.length; i++)
    if (all[i] <= all[i - 1]) return "Each zone has to start higher than the one before, and max has to be highest.";
  return null;
}

/** Top bpm of zone i (0-based): one below where the next zone starts, or max for zone 5. */
export const zoneTop = (zones: HrZones, i: number) => (i < ZONE_COUNT - 1 ? zones.from[i + 1] - 1 : zones.max);

/** Valid zones from stored data, or null. */
export function parseZones(v: unknown): HrZones | null {
  if (!v || typeof v !== "object") return null;
  const z = v as Partial<HrZones>;
  if (!Array.isArray(z.from) || typeof z.max !== "number") return null;
  return zonesProblem(z.from, z.max) ? null : { from: z.from as HrZones["from"], max: z.max };
}
