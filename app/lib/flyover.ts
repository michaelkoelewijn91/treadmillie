import { positionAt, type GpxRoute } from "./gpx";
import { eleAt, findClimbs } from "./route-analysis";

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
 * Route colours from its lowest to its highest point: teal in the valleys,
 * through lime and gold to a hot pink on the tops. Clear of the blue-violet
 * used for the stretch already run, and bright on both the light and the dark map.
 */
export const ELEVATION_COLORS = ["#22d3c5", "#c6f432", "#ffd34d", "#ff8a3d", "#ff4d8d"] as const;

/** Spread colours over at least this many metres, so a flat route doesn't turn into a rainbow over 5 m of bumps. */
const MIN_SPAN_M = 60;
/** At most this many colour stops along the line. */
const MAX_STOPS = 160;

/** The route's lowest and highest point, from the smoothed heights, and the band the colours span. */
export function elevationRange(route: GpxRoute): { min: number; max: number; lo: number; hi: number } {
  let min = Infinity;
  let max = -Infinity;
  for (const e of route.ele) {
    if (e < min) min = e;
    if (e > max) max = e;
  }
  if (!Number.isFinite(min)) return { min: 0, max: 0, lo: 0, hi: MIN_SPAN_M };
  const pad = Math.max(MIN_SPAN_M - (max - min), 0) / 2;
  return { min, max, lo: min - pad, hi: max + pad };
}

/** The colour for a height, 0 = the band's bottom, 1 = its top. */
export function elevationColor(t: number): string {
  const c = ELEVATION_COLORS;
  const x = Math.min(Math.max(t, 0), 1) * (c.length - 1);
  const i = Math.min(Math.floor(x), c.length - 2);
  const f = x - i;
  const rgb = (h: string) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16));
  const a = rgb(c[i]);
  const b = rgb(c[i + 1]);
  return `rgb(${a.map((v, k) => Math.round(v + (b[k] - v) * f)).join(", ")})`;
}

/**
 * A MapLibre `line-gradient` for the whole route, coloured by height. The
 * source needs `lineMetrics: true`. `line-progress` runs 0–1 over the line's
 * length; over a route's few kilometres that matches metres along it closely.
 */
export function elevationGradient(route: GpxRoute): unknown[] {
  const { lo, hi } = elevationRange(route);
  const total = Math.max(route.total, 1);
  const n = Math.min(Math.max(Math.ceil(total / Math.max(route.step, 1)), 1), MAX_STOPS);
  const expr: unknown[] = ["interpolate", ["linear"], ["line-progress"]];
  for (let k = 0; k <= n; k++) {
    const d = (total * k) / n;
    const i = Math.min(Math.round(d / route.step), route.ele.length - 1);
    expr.push(k / n, elevationColor(((route.ele[i] ?? lo) - lo) / (hi - lo)));
  }
  return expr;
}
