import { positionAt, type GpxRoute } from "./gpx";
import { eleAt, findClimbs, STEEP_GRADE } from "./route-analysis";

// Pure helpers for the 3D flyover: geometry on the route and the smoothing
// that turns 1-second sensor updates into a gliding camera. No browser APIs.

export interface LngLat {
  lng: number;
  lat: number;
}

const R = 6371000;
const RAD = Math.PI / 180;

/** Route position `d` metres along, as a MapLibre-style {lng, lat}. */
export function lngLatAt(route: GpxRoute, d: number): LngLat {
  const p = positionAt(route, Math.min(Math.max(d, 0), route.total));
  return { lng: p.lon, lat: p.lat };
}

/** Compass bearing (degrees, 0 = north, clockwise) from a to b. */
export function bearingTo(a: LngLat, b: LngLat): number {
  const φ1 = a.lat * RAD;
  const φ2 = b.lat * RAD;
  const Δλ = (b.lng - a.lng) * RAD;
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  return (Math.atan2(y, x) / RAD + 360) % 360;
}

/** The point `m` metres from `p` towards `bearing`. Flat-earth: fine for the few hundred metres a camera needs. */
export function offset(p: LngLat, bearing: number, m: number): LngLat {
  const b = bearing * RAD;
  const dLat = (m * Math.cos(b)) / R;
  const dLng = (m * Math.sin(b)) / (R * Math.cos(p.lat * RAD));
  return { lng: p.lng + dLng / RAD, lat: p.lat + dLat / RAD };
}

/** Shortest signed turn from angle a to angle b, in degrees (−180…180). */
export function angleDiff(a: number, b: number): number {
  return ((((b - a) % 360) + 540) % 360) - 180;
}

/** How far to move towards a target this frame: exponential smoothing with time constant `tauS`, frame-rate independent. */
export const follow = (dtS: number, tauS: number) => 1 - Math.exp(-dtS / Math.max(tauS, 1e-3));

/**
 * The runner's distance as the screen should show it. The run state updates
 * about once a second; between updates this extrapolates at the current
 * speed (for at most 2 s), and the shown value eases towards that so the
 * marker glides instead of hopping. A jump of more than `snapM` (a resume
 * further along, a source switch) is taken at once.
 */
export class SmoothDistance {
  shown: number | null = null;
  private base = 0;
  private baseAt = 0;
  private mps = 0;

  constructor(
    private tauS = 0.8,
    private snapM = 400,
  ) {}

  /** A new reading from the run: metres along the route and speed in m/s, at time `nowMs`. */
  update(d: number, mps: number, nowMs: number) {
    if (d !== this.base) this.baseAt = nowMs;
    this.base = d;
    this.mps = Math.max(0, mps);
    if (this.shown === null || Math.abs(d - this.shown) > this.snapM) this.shown = d;
  }

  /** Advance to `nowMs`; returns the metres to show. */
  step(nowMs: number, dtS: number, moving: boolean): number {
    const ahead = moving ? this.mps * Math.min((nowMs - this.baseAt) / 1000, 2) : 0;
    const target = this.base + ahead;
    if (this.shown === null) this.shown = target;
    else this.shown += (target - this.shown) * follow(dtS, this.tauS);
    return this.shown;
  }
}

/** Angle easing that turns the short way round. */
export function easeAngle(current: number | null, target: number, dtS: number, tauS: number): number {
  if (current === null) return target;
  return (current + angleDiff(current, target) * follow(dtS, tauS) + 360) % 360;
}

export interface Peak {
  d: number;
  ele: number;
}

/**
 * The top of the next climb ahead of `d` (at least 30 m of gain), or, when no
 * climb is left, the highest point still ahead. Never behind you.
 */
export function nextPeak(route: GpxRoute, d: number, climbs = findClimbs(route, 30, 20)): Peak {
  const c = climbs.find((x) => x.endM > d + 50);
  if (c) return { d: c.endM, ele: eleAt(route, c.endM) };
  let best = { d: route.total, ele: eleAt(route, route.total) };
  for (let x = Math.ceil(d / route.step) * route.step; x <= route.total; x += route.step) {
    const e = eleAt(route, x);
    if (e > best.ele) best = { d: x, ele: e };
  }
  return best;
}

/** The route as [lng, lat] pairs, from `a` to `b` metres along it, with interpolated ends. */
export function lineBetween(route: GpxRoute, a: number, b: number): [number, number][] {
  const out: [number, number][] = [];
  const start = lngLatAt(route, a);
  out.push([start.lng, start.lat]);
  for (const p of route.track) if (p.d > a && p.d < b) out.push([p.lon, p.lat]);
  const end = lngLatAt(route, b);
  out.push([end.lng, end.lat]);
  return out;
}

/**
 * Route colours by grade, the same bands as the Grade ahead chart: orange
 * for steep, lime for a climb. Two differ from the chart so they read on the
 * map: downhill is a bright cyan (the chart's soft peri-blue melts into the
 * grey Map style), and flat is a pale grey-blue (the chart's dark empty-bar
 * colour would vanish on the Night map).
 */
export const GRADE_BANDS = [
  { min: STEEP_GRADE, color: "#ff8a3d" },
  { min: 3, color: "#c6f432" },
  { min: -2, color: "#c9cdeb" },
  { min: -Infinity, color: "#22d8f0" },
] as const;

export const gradeColor = (g: number) => GRADE_BANDS.find((b) => g >= b.min)!.color;

/**
 * A MapLibre `line-gradient` for the whole route, coloured by grade in hard
 * bands. The source needs `lineMetrics: true`. A `step` (not `interpolate`)
 * also makes MapLibre size the colour ramp to the line, so 10 m bits stay
 * sharp on a long route. `line-progress` runs 0–1 over the line's length;
 * over a route's few kilometres that matches metres along it closely.
 */
export function gradeGradient(route: GpxRoute): unknown[] {
  const total = Math.max(route.total, 1);
  const n = route.grade.length;
  let last = gradeColor(route.grade[0] ?? 0);
  const expr: unknown[] = ["step", ["line-progress"], last];
  for (let i = 1; i < n; i++) {
    const c = gradeColor(route.grade[i]);
    if (c === last) continue;
    const at = (i * route.step) / total;
    if (at >= 1) break;
    expr.push(at, c);
    last = c;
  }
  return expr;
}
