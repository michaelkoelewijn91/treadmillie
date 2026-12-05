import { useMemo, type ReactNode } from "react";
import type { GpxRoute } from "~/lib/gpx";
import { profilePoints } from "~/lib/route-analysis";
import type { Sample } from "~/lib/inclinist";

// The route's elevation as an SVG that stretches to its box. Everything is
// drawn in a 1000×260 viewBox; overlays are HTML positioned in % with
// `geo.left(d)` and `geo.top(ele)` so text never stretches.

const W = 1000;
const H = 260;

type Pt = [number, number];

export interface Geo {
  /** % from the left for `d` metres along the route */
  left: (d: number) => number;
  /** % from the top for an elevation */
  top: (ele: number) => number;
  lo: number;
  hi: number;
}

interface Props {
  route: GpxRoute;
  /** your position: the profile splits into done (left) and to go (right) */
  posM?: number;
  /** a stretch to draw in flame, e.g. the next steep section */
  highlight?: [number, number] | null;
  /** heart rate samples to draw as a pink line */
  hr?: Sample[];
  /** dashed elevation gridlines with labels on the left */
  grid?: boolean;
  /** space kept free at the top and bottom, in viewBox units */
  padTop?: number;
  padBottom?: number;
  /** "run": thick lime done line, dashed to-go line. "flat": one lime line on a filled area. */
  look: "run" | "flat";
  fill?: string;
  doneFill?: string;
  label: string;
  className?: string;
  children?: (geo: Geo) => ReactNode;
}

const line = (pts: Pt[]) => pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
const area = (pts: Pt[]) =>
  pts.length ? `${line(pts)} L${pts[pts.length - 1][0].toFixed(1)} ${H} L${pts[0][0].toFixed(1)} ${H} Z` : "";

/** The points between a and b (in x units), with interpolated ends. */
function slice(pts: Pt[], a: number, b: number): Pt[] {
  const out: Pt[] = [];
  const at = (x: number): Pt => {
    const j = pts.findIndex((p) => p[0] >= x);
    if (j === -1) return pts[pts.length - 1];
    if (j === 0) return pts[0];
    const [x0, y0] = pts[j - 1];
    const [x1, y1] = pts[j];
    return [x, y0 + ((x - x0) / (x1 - x0 || 1)) * (y1 - y0)];
  };
  if (b <= a) return out;
  out.push(at(a));
  for (const p of pts) if (p[0] > a && p[0] < b) out.push(p);
  out.push(at(b));
  return out;
}

/** Elevation steps for gridlines: 3 or so round numbers inside [lo, hi]. */
export function gridSteps(lo: number, hi: number): number[] {
  const span = hi - lo;
  const step = [10, 20, 25, 50, 100, 200, 250, 500, 1000].find((s) => span / s <= 3) ?? 1000;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) out.push(v);
  return out;
}

export function ProfileChart({
  route,
  posM,
  highlight,
  hr,
  grid,
  padTop = 30,
  padBottom = 20,
  look,
  fill = "var(--color-raised)",
  doneFill = "var(--color-done)",
  label,
  className = "",
  children,
}: Props) {
  const g = useMemo(() => {
    const raw = profilePoints(route);
    let lo = Math.min(...raw.map((p) => p[1]));
    let hi = Math.max(...raw.map((p) => p[1]));
    if (hi - lo < 20) {
      lo -= 10;
      hi += 10;
    }
    const xOf = (d: number) => (d / route.total) * W;
    const yOf = (e: number) => H - padBottom - ((e - lo) / (hi - lo)) * (H - padTop - padBottom);
    const pts: Pt[] = raw.map(([d, e]) => [xOf(d), yOf(e)]);
    const geo: Geo = { left: (d) => (xOf(d) / W) * 100, top: (e) => (yOf(e) / H) * 100, lo, hi };
    return { pts, xOf, yOf, geo };
  }, [route, padTop, padBottom]);

  const hrLine = useMemo(() => {
    if (!hr?.length) return null;
    // one point per ~1/250 of the route, averaged
    const bins = new Map<number, { s: number; n: number }>();
    for (const x of hr) {
      if (!x.hr) continue;
      const k = Math.round((x.d / route.total) * 250);
      const b = bins.get(k) ?? { s: 0, n: 0 };
      b.s += x.hr;
      b.n++;
      bins.set(k, b);
    }
    const pts = [...bins.entries()].sort((a, b) => a[0] - b[0]).map(([k, b]) => [k * 4, b.s / b.n] as Pt);
    if (pts.length < 2) return null;
    const lo = Math.min(...pts.map((p) => p[1])) - 5;
    const hi = Math.max(...pts.map((p) => p[1])) + 5;
    return pts.map(([x, v]) => [x, 20 + (1 - (v - lo) / (hi - lo)) * (H - 60)] as Pt);
  }, [hr, route.total]);

  const { pts, xOf, yOf, geo } = g;
  const posX = posM !== undefined ? xOf(Math.min(posM, route.total)) : undefined;
  const done = posX !== undefined ? slice(pts, 0, posX) : [];
  const hl = highlight ? slice(pts, xOf(highlight[0]), xOf(Math.min(highlight[1], route.total))) : [];

  return (
    <div className={`relative ${className}`}>
      <svg
        role="img"
        aria-label={label}
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        className="absolute inset-0 size-full"
      >
        {grid && (
          <g stroke="var(--color-line)" strokeWidth="1" strokeDasharray="3 6" vectorEffect="non-scaling-stroke">
            {gridSteps(geo.lo, geo.hi).map((v) => (
              <line key={v} x1="0" x2={W} y1={yOf(v)} y2={yOf(v)} vectorEffect="non-scaling-stroke" />
            ))}
          </g>
        )}
        <path d={area(pts)} fill={fill} />
        {done.length > 1 && <path d={area(done)} fill={doneFill} />}
        {hl.length > 1 && <path d={area(hl)} fill="var(--color-steep)" />}

        {look === "run" ? (
          <>
            {posX !== undefined && (
              <path
                d={line(slice(pts, posX, W))}
                fill="none"
                stroke="var(--color-peri)"
                strokeWidth="2.5"
                strokeDasharray="2 7"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
            )}
            {done.length > 1 && (
              <path
                d={line(done)}
                fill="none"
                stroke="var(--color-lime)"
                strokeWidth="5"
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
            )}
            {posX === undefined && (
              <path
                d={line(pts)}
                fill="none"
                stroke="var(--color-lime)"
                strokeWidth="3"
                vectorEffect="non-scaling-stroke"
              />
            )}
          </>
        ) : (
          <>
            {posX !== undefined && posX < W && (
              <path
                d={line(slice(pts, posX, W))}
                fill="none"
                stroke="var(--color-peri)"
                strokeWidth="2.5"
                strokeDasharray="2 7"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
            )}
            <path
              d={line(posX !== undefined ? done : pts)}
              fill="none"
              stroke="var(--color-lime)"
              strokeWidth="3"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          </>
        )}
        {hl.length > 1 && (
          <path
            d={line(hl)}
            fill="none"
            stroke="var(--color-flame)"
            strokeWidth="5"
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        )}
        {hrLine && (
          <path
            d={line(hrLine)}
            fill="none"
            stroke="var(--color-pink)"
            strokeWidth="2.5"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        )}
      </svg>
      {children?.(geo)}
    </div>
  );
}

/** Kilometre labels under a profile, placed where they belong. */
export function KmAxis({ totalM, className = "" }: { totalM: number; className?: string }) {
  const totalKm = totalM / 1000;
  const step = [0.5, 1, 2, 5, 10, 20, 50, 100].find((s) => totalKm / s <= 5) ?? 100;
  const ticks: number[] = [];
  for (let k = step; k < totalKm - step * 0.4; k += step) ticks.push(k);
  return (
    <div aria-hidden="true" className={`relative h-4 text-xs text-mist ${className}`}>
      <span className="absolute left-0">0 km</span>
      {ticks.map((k) => (
        <span key={k} className="absolute -translate-x-1/2" style={{ left: `${(k / totalKm) * 100}%` }}>
          {k}
        </span>
      ))}
      <span className="absolute right-0">{totalKm.toFixed(1)} km</span>
    </div>
  );
}
