import { useEffect, useRef, useState } from "react";
import { signed } from "~/lib/format";
import { gradeAt, type GpxRoute } from "~/lib/gpx";
import { ascentBetween, avgGrade, eleAt, gradeAhead, STEEP_GRADE } from "~/lib/route-analysis";
import { CountUp } from "./motion";
import { SCALE_MAX, SCALE_MIN, scaleFactor, type Snapshot, type Inclinist } from "~/lib/inclinist";

// The run screen's incline panel: what the treadmill is doing and why,
// how much climbing is left, and the grade over the next 500 m.

const AHEAD_M = 500;
const BAR_M = 100;
const SCALE_STEP = 5;

export function InclinePanel({
  s,
  runner,
  overlay = false,
}: {
  s: Snapshot;
  runner: Inclinist;
  /** smaller and see-through, for the side of the full-screen run map */
  overlay?: boolean;
}) {
  const route = s.route!;
  const now = s.treadmill.inclinePct ?? s.targetIncline ?? 0;
  const routeHere = s.currentGrade ?? gradeAt(route, s.routeDist);
  const step = Math.max(s.incRange.step, 0.5);
  const canControl = s.treadmillCanControl;
  const st = s.settings;
  const scale = scaleFactor(st);
  const maxI = Math.min(Number(st.maxInc), s.incRange.max);
  const minI = Math.max(Number(st.minInc), s.incRange.min);
  const wanted = routeHere * scale;

  let why: string;
  if (!canControl) why = "This treadmill only reports its incline; set it by hand on the console.";
  else if (!s.inclineAuto) why = "Set by hand. Tap the middle button to follow the route again.";
  else {
    why = "Follows the route.";
    if (scale !== 1) why += ` Scaled to ${Math.round(scale * 100)}%.`;
    if (wanted > maxI) why += ` Capped at your max of ${signed(maxI, 1)}%.`;
    else if (wanted < minI) why += ` Held at your min of ${signed(minI, 1)}%.`;
  }

  return (
    <section
      aria-label="Incline"
      className={
        overlay
          ? "flex w-full min-w-0 flex-col gap-4.5 rounded-[28px] bg-night/80 px-6 py-5 backdrop-blur-md"
          : "flex min-w-0 flex-[1.1_1_560px] flex-col gap-5 rounded-[30px] bg-panel px-6.5 py-6"
      }
    >
      <div className={`flex items-stretch ${overlay ? "gap-4.5" : "flex-wrap gap-6"}`}>
        <div className={`flex flex-col gap-1.5 ${overlay ? "w-[165px] flex-none" : "flex-[1_1_240px]"}`}>
          <p className={`font-medium text-mist ${overlay ? "text-base" : "text-[15px]"}`}>Treadmill incline</p>
          <p
            className={`relative leading-[0.92] font-extrabold tracking-[-0.04em] text-lime ${
              overlay ? "text-[66px]" : "text-[clamp(64px,7vw,92px)]"
            }`}
          >
            <CountUp value={now} format={(n) => signed(Math.abs(n) < 0.05 ? 0 : n, 1)} />
            <span className={overlay ? "text-[32px]" : "text-[38px]"}>%</span>
            <InclineNudge value={now} />
          </p>
          <p className={`mt-1 text-sm text-haze`}>
            {overlay ? "Route here" : "Route under your feet"}:{" "}
            <strong className="font-bold text-white">{signed(routeHere, 1)}%</strong>
          </p>
          <ScaleStepper scalePct={Math.round(scale * 100)} runner={runner} compact={overlay} />
          {/* on the map the reason is a tooltip on the auto button, to keep the panel short */}
          {!overlay && <p className="text-sm text-mist">{why}</p>}
          {!overlay && (
            <InclineButtons s={s} runner={runner} step={step} canControl={canControl} why={why} />
          )}
        </div>
        <ClimbLeftCard route={route} d={s.routeDist} climbedM={s.session?.climbedM ?? 0} compact={overlay} />
      </div>
      {overlay && <InclineButtons s={s} runner={runner} step={step} canControl={canControl} why={why} compact />}
      <GradeAhead route={route} d={s.routeDist} compact={overlay} />
    </section>
  );
}

/** A small arrow that flashes up or down when the treadmill's incline changes. */
function InclineNudge({ value }: { value: number }) {
  const prev = useRef(value);
  const [nudge, setNudge] = useState<{ up: boolean; n: number } | null>(null);
  useEffect(() => {
    if (Math.abs(value - prev.current) >= 0.05) setNudge((x) => ({ up: value > prev.current, n: (x?.n ?? 0) + 1 }));
    prev.current = value;
  }, [value]);
  if (!nudge) return null;
  return (
    <span
      key={nudge.n}
      aria-hidden="true"
      className={`absolute top-0 -ml-1 inline-block text-[0.4em] ${nudge.up ? "nudge-up text-lime" : "nudge-down text-peri"}`}
    >
      {nudge.up ? "▲" : "▼"}
    </span>
  );
}

function InclineButtons({
  s,
  runner,
  step,
  canControl,
  why,
  compact = false,
}: {
  s: Snapshot;
  runner: Inclinist;
  step: number;
  canControl: boolean;
  why: string;
  compact?: boolean;
}) {
  const round = compact ? "size-12" : "size-11.5";
  return (
          <div className={`flex items-center gap-2.5 ${compact ? "" : "mt-auto pt-3"}`}>
            <button
              type="button"
              aria-label={`Lower incline by ${step}%`}
              disabled={!canControl}
              onClick={() => runner.nudgeIncline(-step)}
              className={`${round} flex-none cursor-pointer rounded-full bg-raised text-[22px] font-bold enabled:hover:bg-track disabled:cursor-not-allowed disabled:opacity-45`}
            >
              −
            </button>
            <button
              type="button"
              aria-pressed={s.inclineAuto}
              disabled={!canControl || s.inclineAuto}
              onClick={runner.setInclineAuto}
              title={compact ? why : undefined}
              className={`inline-flex ${compact ? "h-12 text-base" : "h-11.5 text-sm"} flex-1 items-center justify-center gap-2 rounded-full border-2 font-bold ${
                s.inclineAuto ? "border-lime text-lime" : "cursor-pointer border-track text-white hover:border-peri"
              } disabled:cursor-default`}
            >
              <span className={`size-2 rounded-full ${s.inclineAuto ? "bg-lime" : "bg-flame"}`} />
              {!canControl
                ? compact
                  ? "Read-only"
                  : "Read-only treadmill"
                : s.inclineAuto
                  ? compact
                    ? "Auto"
                    : "Auto · following route"
                  : compact
                    ? "Manual · tap for auto"
                    : "Manual · back to auto"}
            </button>
            <button
              type="button"
              aria-label={`Raise incline by ${step}%`}
              disabled={!canControl}
              onClick={() => runner.nudgeIncline(step)}
              className={`${round} flex-none cursor-pointer rounded-full bg-raised text-[22px] font-bold enabled:hover:bg-track disabled:cursor-not-allowed disabled:opacity-45`}
            >
              +
            </button>
          </div>
  );
}

/** The setup screen's incline scale, changeable mid-run in 5% steps. */
function ScaleStepper({ scalePct, runner, compact }: { scalePct: number; runner: Inclinist; compact: boolean }) {
  const set = (delta: number) => {
    // snap to the 5% grid, so a typed-in 92% goes to 90% or 95%
    const next = Math.round((scalePct + delta) / SCALE_STEP) * SCALE_STEP;
    runner.updateSettings({ scale: String(Math.min(Math.max(next, SCALE_MIN), SCALE_MAX)) });
  };
  const btn =
    "size-8 flex-none cursor-pointer rounded-full bg-raised text-lg leading-none font-bold enabled:hover:bg-track disabled:cursor-not-allowed disabled:opacity-45";
  return (
    <div
      role="group"
      aria-label="Incline scale"
      title="Makes the route's hills gentler or steeper. At 50%, a 10% climb becomes 5%."
      className={`flex items-center gap-2 ${compact ? "mt-1" : "mt-1.5"}`}
    >
      <span className="text-sm text-haze">Scale</span>
      <button
        type="button"
        aria-label={`Lower incline scale by ${SCALE_STEP}%`}
        disabled={scalePct <= SCALE_MIN}
        onClick={() => set(-SCALE_STEP)}
        className={btn}
      >
        −
      </button>
      <output aria-live="polite" className="min-w-[3.25em] text-center text-base font-bold text-white tabular-nums">
        {scalePct}%
      </output>
      <button
        type="button"
        aria-label={`Raise incline scale by ${SCALE_STEP}%`}
        disabled={scalePct >= SCALE_MAX}
        onClick={() => set(SCALE_STEP)}
        className={btn}
      >
        +
      </button>
    </div>
  );
}

function ClimbLeftCard({
  route,
  d,
  climbedM,
  compact = false,
}: {
  route: GpxRoute;
  d: number;
  climbedM: number;
  /** no ring and fewer lines, for the run map overlay */
  compact?: boolean;
}) {
  const leftM = Math.round(ascentBetween(route, d, route.total));
  const climbed = Math.round(climbedM);
  const here = Math.round(eleAt(route, d));
  const R = 46;
  const C = 2 * Math.PI * R;
  // the ring fills up with the climbing done so far
  const fillFrac = climbed + leftM > 0 ? climbed / (climbed + leftM) : 1;

  if (compact)
    return (
      <div className="flex min-w-0 flex-1 flex-col justify-center gap-0.5 rounded-2xl bg-raised/70 px-4.5 py-4">
        <p className="text-base font-medium text-haze">Climbing left</p>
        <p className="text-[44px] leading-none font-extrabold tracking-[-0.03em] text-lime">
          <CountUp value={leftM} format={(n) => String(Math.round(n))} />
          <span className="ml-1 text-xl tracking-normal">m</span>
        </p>
        <p className="mt-1.5 text-sm text-white">+{climbed} m climbed</p>
        <p className="text-sm text-haze">Altitude {here} m</p>
      </div>
    );

  return (
    <div className="flex flex-[1_1_240px] items-center gap-4.5 rounded-3xl bg-raised p-4.5">
      <div className="relative size-27 flex-none">
        <svg width="108" height="108" viewBox="0 0 108 108" aria-hidden="true">
          <circle cx="54" cy="54" r={R} fill="none" stroke="var(--color-track)" strokeWidth="10" />
          <circle
            cx="54"
            cy="54"
            r={R}
            fill="none"
            stroke="var(--color-lime)"
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={`${Math.max(fillFrac * C, 1)} ${C}`}
            className="motion-safe:transition-[stroke-dasharray] motion-safe:duration-1000 motion-safe:ease-linear"
            transform="rotate(-90 54 54)"
          />
        </svg>
        <span className="absolute inset-0 flex flex-col items-center justify-center leading-none">
          <span className="text-[26px] font-extrabold">{Math.round(fillFrac * 100)}%</span>
          <span className="mt-1 text-xs text-haze">climbed</span>
        </span>
      </div>
      <div className="min-w-0">
        <p className="text-[15px] font-medium text-haze">Climbing left</p>
        <p className="text-[52px] leading-none font-extrabold tracking-[-0.03em] text-lime">
          <CountUp value={leftM} format={(n) => String(Math.round(n))} />
          <span className="ml-1.5 text-2xl tracking-normal">m</span>
        </p>
        <p className="mt-1.5 text-sm text-white">+{climbed} m climbed so far</p>
        <p className="text-sm text-haze">Altitude {here} m</p>
      </div>
    </div>
  );
}

const BANDS = [
  { min: STEEP_GRADE, bar: "bg-flame", label: `Steep, ${STEEP_GRADE}%+` },
  { min: 3, bar: "bg-lime", label: "Climb" },
  { min: -2, bar: "bg-track", label: "Flat" },
  { min: -Infinity, bar: "bg-peri", label: "Downhill" },
];
const band = (g: number) => BANDS.find((b) => g >= b.min)!;

const PLOT_H = 88; // px for the bars, split between up and down

/**
 * The route's real grade for the next 500 m, one thin bar per sample
 * (every 10 m), grouped per 100 m of the route. Each group is labelled with
 * its average grade (rise over 100 m), so the numbers add up to the same
 * per-km figures as a Strava or Garmin breakdown; the bars still show the
 * short steeper and gentler bits inside it.
 * The groups sit on the route's own 100 m grid and the strip slides left as
 * you run, so the bars glide towards "You" instead of jumping.
 */
function GradeAhead({ route, d, compact = false }: { route: GpxRoute; d: number; compact?: boolean }) {
  const perBar = Math.round(BAR_M / route.step);
  const startM = Math.floor(d / BAR_M) * BAR_M;
  const count = AHEAD_M / BAR_M + 1; // one extra group slides in from the right
  const grades = gradeAhead(route, startM, count * BAR_M);
  const groups: number[][] = [];
  for (let k = 0; k < grades.length; k += perBar) groups.push(grades.slice(k, k + perBar));
  // only what's in view sets the scale and the summary
  const visible = gradeAhead(route, d, AHEAD_M);
  const up = Math.max(STEEP_GRADE + 2, ...visible);
  const down = Math.max(0, ...visible.map((g) => -g));
  const downShare = down > 0 ? Math.max(0.25, down / (up + down)) : 0;
  const plotH = compact ? 72 : PLOT_H;
  const upH = plotH * (1 - downShare);
  const downH = plotH * downShare;
  const ticks = [0, 100, 200, 300, 400, 500];
  const labels = groups.map((_, k) => avgGrade(route, startM + k * BAR_M, startM + (k + 1) * BAR_M));
  const aheadAvg = avgGrade(route, d, d + AHEAD_M);
  const shift = ((d - startM) / (count * BAR_M)) * 100; // % of the strip's own width
  const viewLabels = labels.slice(0, AHEAD_M / BAR_M);

  return (
    <div className={`flex flex-col ${compact ? "gap-2" : "gap-3"}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
        <p className={`font-bold ${compact ? "text-base" : "text-[15px]"}`}>
          Grade ahead{" "}
          <span className="font-medium text-mist">
            {compact
              ? `· next 500 m ${signed(aheadAvg, 1)}%`
              : `· next 500 m averages ${signed(aheadAvg, 1)}%, labels per 100 m`}
          </span>
        </p>
        <ul className={`${compact ? "hidden" : "flex"} flex-wrap gap-x-3.5 gap-y-1 text-xs text-haze`} aria-label="Colours">
          {BANDS.map((b) => (
            <li key={b.label} className="inline-flex items-center gap-1.5">
              <span className={`size-2.5 rounded-sm ${b.bar}`} />
              {b.label}
            </li>
          ))}
        </ul>
      </div>
      {/* room on the right so "500 m" can sit centred under its tick, like the others */}
      <div className="flex flex-col gap-[inherit] pr-4.5">
      <div
        role="img"
        aria-label={`Average grade in each 100 m of the next 500 m: ${viewLabels.map((g) => `${Math.round(g)}%`).join(", ")}. ${signed(aheadAvg, 1)}% over the whole 500 m.`}
        className="relative overflow-hidden"
      >
        <div
          // a new 100 m group: jump into place without animating backwards
          key={startM}
          className="flex motion-safe:transition-transform motion-safe:duration-1000 motion-safe:ease-linear"
          style={{
            width: `${(count / (AHEAD_M / BAR_M)) * 100}%`,
            transform: `translateX(-${shift}%)`,
          }}
        >
          {groups.map((gs, k) => {
            const label = labels[k];
            const h = (g: number) => (g >= 0 ? Math.max((g / up) * upH, 2) : Math.max((-g / down) * downH, 2));
            return (
              <div key={k} className="flex min-w-0 flex-1 flex-col items-stretch pr-1">
                <div className="flex flex-col justify-end" style={{ height: upH + (compact ? 22 : 18) }}>
                  {label >= 0 && (
                    <span className={`mb-1 text-center font-bold text-white ${compact ? "text-sm" : "text-xs"}`}>{Math.round(label)}%</span>
                  )}
                  <div className="flex items-end gap-px">
                    {gs.map((g, j) => (
                      <span
                        key={j}
                        className={`flex-1 rounded-t-[2px] ${g >= 0 ? band(g).bar : ""}`}
                        style={{ height: g >= 0 ? h(g) : 0 }}
                      />
                    ))}
                  </div>
                </div>
                <span className="-mr-1 h-0.5 bg-line" />
                {down > 0 && (
                  <div className="flex flex-col" style={{ height: downH + (compact ? 22 : 18) }}>
                    <div className="flex items-start gap-px">
                      {gs.map((g, j) => (
                        <span
                          key={j}
                          className={`flex-1 rounded-b-[2px] ${g < 0 ? band(g).bar : ""}`}
                          style={{ height: g < 0 ? h(g) : 0 }}
                        />
                      ))}
                    </div>
                    {label < 0 && (
                      <span className={`mt-1 text-center font-bold text-white ${compact ? "text-sm" : "text-xs"}`}>
                        {signed(Math.round(label))}%
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <span aria-hidden="true" className="absolute top-0 bottom-0 left-0 w-0.5 bg-lime" />
      </div>
      <div aria-hidden="true" className={`relative -mt-1.5 text-mist ${compact ? "h-6 text-sm" : "h-5 text-xs"}`}>
        {ticks.map((m) => (
          <span
            key={m}
            className={`absolute top-0 flex flex-col ${m === 0 ? "items-start font-bold text-lime" : "-translate-x-1/2 items-center"}`}
            style={{ left: `${(m / AHEAD_M) * 100}%` }}
          >
            <span className={`h-1.5 w-0.5 ${m === 0 ? "bg-lime" : "bg-line"}`} />
            <span className="whitespace-nowrap">{m === 0 ? "You" : `${m} m`}</span>
          </span>
        ))}
      </div>
      </div>
    </div>
  );
}
