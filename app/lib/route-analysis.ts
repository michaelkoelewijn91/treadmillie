import type { GpxRoute, Waypoint } from "./gpx";

// Pure helpers that read things off a parsed route: elevation at a point,
// steep sections ahead, climbs, capped sections. No browser APIs.

const idx = (route: GpxRoute, d: number) => Math.min(Math.max(Math.round(d / route.step), 0), route.ele.length - 1);

/** Smoothed elevation (m) at `d` metres along the route. */
export function eleAt(route: GpxRoute, d: number): number {
  return route.ele[idx(route, d)];
}

/** Metres climbed on the route between `a` and `b` metres. */
export function ascentBetween(route: GpxRoute, a: number, b: number): number {
  const i0 = idx(route, Math.min(a, b));
  const i1 = idx(route, Math.max(a, b));
  let up = 0;
  for (let i = i0 + 1; i <= i1; i++) {
    const dz = route.ele[i] - route.ele[i - 1];
    if (dz > 0) up += dz;
  }
  return up;
}

/** The highest point: where it is and how high. */
export function summit(route: GpxRoute): { d: number; ele: number } {
  let best = 0;
  route.ele.forEach((v, i) => {
    if (v > route.ele[best]) best = i;
  });
  return { d: best * route.step, ele: route.ele[best] };
}

/** The first waypoint still ahead of `d`. */
export function nextWaypoint(route: GpxRoute, d: number): Waypoint | null {
  return route.waypoints.find((w) => w.d > d + 5) ?? null;
}

/** Grade from which a section counts as "steep" and gets called out. */
export const STEEP_GRADE = 10;

export interface SteepSection {
  /** metres from `d` to the start of the section (0 when you're on it) */
  inM: number;
  /** metres from where it starts (or from `d`, when you're on it) to its end */
  lengthM: number;
  /** average grade over the section, % */
  grade: number;
  /** steepest point in the section, % */
  peak: number;
}

/** Shorter steep bits than this are bumps, not sections worth a callout. */
const MIN_STEEP_M = 50;

/**
 * The steep section you're on (`inM` 0, length = what's left of it), or the
 * next one that starts within `windowM` metres. A section is a stretch of at
 * least 50 m that averages `threshold` % or more.
 */
export function steepAhead(route: GpxRoute, d: number, windowM = 1000, threshold = STEEP_GRADE): SteepSection | null {
  const g = route.grade;
  let i = idx(route, d);
  const end = Math.min(idx(route, d + windowM), g.length - 1);
  while (i <= end) {
    while (i <= end && g[i] < threshold) i++;
    if (i > end) return null;
    const start = i;
    let peak = g[i];
    let sum = 0;
    // a section ends once the grade drops clearly below the threshold
    while (i < g.length && g[i] >= threshold - 2) {
      peak = Math.max(peak, g[i]);
      sum += g[i];
      i++;
    }
    const avg = sum / (i - start);
    if ((i - start) * route.step >= MIN_STEEP_M && avg >= threshold) {
      const from = Math.max(start * route.step, d);
      return { inM: from - d, lengthM: i * route.step - from, grade: avg, peak };
    }
  }
  return null;
}

/**
 * The route's own grade (%) at every sample over the next `windowM` metres,
 * one value per `route.step` metres. No averaging: these are the values the
 * treadmill follows.
 */
export function gradeAhead(route: GpxRoute, d: number, windowM = 1000): number[] {
  const n = Math.round(windowM / route.step);
  const last = route.grade.length - 1;
  return Array.from({ length: n }, (_, k) => route.grade[Math.min(idx(route, d + k * route.step), last)]);
}

/**
 * Average grade (%) from `a` to `b` metres: the rise over the distance, the
 * way a per-km breakdown (Strava, Garmin) works it out.
 */
export function avgGrade(route: GpxRoute, a: number, b: number): number {
  const i0 = idx(route, Math.min(a, b));
  const i1 = idx(route, Math.max(a, b));
  return i1 > i0 ? ((route.ele[i1] - route.ele[i0]) / ((i1 - i0) * route.step)) * 100 : 0;
}

export interface Climb {
  startM: number;
  endM: number;
  gainM: number;
}

/**
 * Notable climbs: a stretch from a low point to a high point that gains at
 * least `minGain` metres, ending when the route drops `dropTolerance` metres
 * below the top.
 */
export function findClimbs(route: GpxRoute, minGain = 80, dropTolerance = 40): Climb[] {
  const e = route.ele;
  const climbs: Climb[] = [];
  let lo = 0;
  let hi = 0;
  for (let i = 1; i < e.length; i++) {
    if (e[i] > e[hi]) hi = i;
    const dropped = e[hi] - e[i] >= dropTolerance;
    if (dropped || i === e.length - 1) {
      if (hi > lo && e[hi] - e[lo] >= minGain)
        climbs.push({ startM: lo * route.step, endM: hi * route.step, gainM: e[hi] - e[lo] });
    }
    if (dropped || e[i] < e[lo]) {
      // start looking for the next climb from here
      lo = i;
      hi = i;
    }
  }
  return climbs;
}

export interface CapWarning {
  kind: "max" | "min";
  /** the route's steepest grade in that direction, before scaling */
  routeGrade: number;
  limit: number;
  lengthM: number;
}

/** Stretches where the scaled route grade is outside the incline limits. */
export function capWarnings(route: GpxRoute, scale: number, minInc: number, maxInc: number): CapWarning[] {
  let overM = 0;
  let underM = 0;
  let minGrade = 0;
  for (const g of route.grade) {
    if (g * scale > maxInc) overM += route.step;
    if (g * scale < minInc) underM += route.step;
    minGrade = Math.min(minGrade, g);
  }
  const out: CapWarning[] = [];
  if (overM > 0) out.push({ kind: "max", routeGrade: route.maxGrade, limit: maxInc, lengthM: overM });
  if (underM > 0) out.push({ kind: "min", routeGrade: minGrade, limit: minInc, lengthM: underM });
  return out;
}

/**
 * Rough finish-time range in hours, for runners doing 8–11 km/h on the flat
 * and losing about an hour per 1000 m of climbing.
 */
export function estimateHours(route: GpxRoute): [number, number] {
  const km = route.total / 1000;
  const climb = route.ascent / 1000;
  return [km / 11 + climb, km / 8 + climb];
}

/** Down-sampled [distance m, elevation m] points for drawing, at most `max` of them. */
export function profilePoints(route: GpxRoute, max = 400): [number, number][] {
  const n = route.ele.length;
  const every = Math.max(1, Math.ceil(n / max));
  const pts: [number, number][] = [];
  for (let i = 0; i < n; i += every) pts.push([i * route.step, route.ele[i]]);
  if ((n - 1) % every !== 0) pts.push([(n - 1) * route.step, route.ele[n - 1]]);
  pts[pts.length - 1][0] = route.total; // the last sample sits at the finish
  return pts;
}
