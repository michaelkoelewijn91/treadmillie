import { num, shortDist, signed } from "~/lib/format";
import { gradeAt, type GpxRoute } from "~/lib/gpx";
import { avgGrade, gradeAhead, STEEP_GRADE, type SteepSection } from "~/lib/route-analysis";
import type { Snapshot, Inclinist } from "~/lib/inclinist";

// The run screen's incline panel: what the treadmill is doing and why,
// the next steep climb, and the grade over the next kilometre.

const AHEAD_M = 1000;
const BAR_M = 100;

export function InclinePanel({
  s,
  runner,
  steep,
  overlay = false,
}: {
  s: Snapshot;
  runner: Inclinist;
  steep: SteepSection | null;
  /** smaller and see-through, for the side of the full-screen run map */
  overlay?: boolean;
}) {
  const route = s.route!;
  const now = s.treadmill.inclinePct ?? s.targetIncline ?? 0;
  const routeHere = s.currentGrade ?? gradeAt(route, s.routeDist);
  const step = Math.max(s.incRange.step, 0.5);
  const canControl = s.treadmillCanControl;
  const st = s.settings;
  const ahead = num(st.ahead, 0);
  const scale = num(st.scale, 100) / 100;
  const maxI = Math.min(Number(st.maxInc), s.incRange.max);
  const minI = Math.max(Number(st.minInc), s.incRange.min);
  const wanted = gradeAt(route, s.routeDist + ahead) * scale;

  let why: string;
  if (!canControl) why = "This treadmill only reports its incline; set it by hand on the console.";
  else if (!s.inclineAuto) why = "Set by hand. Tap the middle button to follow the route again.";
  else {
    why = ahead > 0 ? `Follows the route ${ahead} m ahead, because the motor needs a moment.` : "Follows the route.";
    if (scale !== 1) why += ` Scaled to ${Math.round(scale * 100)}%.`;
    if (wanted > maxI) why += ` Capped at your max of ${signed(maxI, 1)}%.`;
    else if (wanted < minI) why += ` Held at your min of ${signed(minI, 1)}%.`;
  }

  return (
    <section
      aria-label="Incline"
      className={
        overlay
          ? "flex min-w-0 flex-col gap-3.5 rounded-[24px] bg-night/80 px-5 py-4 backdrop-blur-md"
          : "flex min-w-0 flex-[1.1_1_560px] flex-col gap-5 rounded-[30px] bg-panel px-6.5 py-6"
      }
    >
      <div className={`flex items-stretch ${overlay ? "gap-3.5" : "flex-wrap gap-6"}`}>
        <div className={`flex flex-col gap-1.5 ${overlay ? "w-[130px] flex-none" : "flex-[1_1_240px]"}`}>
          <p className={`font-medium text-mist ${overlay ? "text-[13px]" : "text-[15px]"}`}>Treadmill incline</p>
          <p
            className={`leading-[0.92] font-extrabold tracking-[-0.04em] text-lime ${
              overlay ? "text-[52px]" : "text-[clamp(64px,7vw,92px)]"
            }`}
          >
            {signed(now, 1)}
            <span className={overlay ? "text-[26px]" : "text-[38px]"}>%</span>
          </p>
          <p className={`mt-1 text-haze ${overlay ? "text-xs" : "text-sm"}`}>
            {overlay ? "Route here" : "Route under your feet"}:{" "}
            <strong className="font-bold text-white">{signed(routeHere, 1)}%</strong>
          </p>
          {/* on the map the reason is a tooltip on the auto button, to keep the panel short */}
          {!overlay && <p className="text-sm text-mist">{why}</p>}
          {!overlay && (
            <InclineButtons s={s} runner={runner} step={step} canControl={canControl} why={why} />
          )}
        </div>
        <SteepCard
          steep={steep}
          ahead={canControl && s.inclineAuto ? ahead : 0}
          maxI={maxI}
          scale={scale}
          compact={overlay}
        />
      </div>
      {overlay && <InclineButtons s={s} runner={runner} step={step} canControl={canControl} why={why} compact />}
      <GradeAhead route={route} d={s.routeDist} compact={overlay} />
    </section>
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
  const round = compact ? "size-10" : "size-11.5";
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
              className={`inline-flex ${compact ? "h-10" : "h-11.5"} flex-1 items-center justify-center gap-2 rounded-full border-2 text-sm font-bold ${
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

function SteepCard({
  steep,
  ahead,
  maxI,
  scale,
  compact = false,
}: {
  steep: SteepSection | null;
  ahead: number;
  maxI: number;
  scale: number;
  /** no ring and fewer lines, for the run map overlay */
  compact?: boolean;
}) {
  const R = 46;
  const C = 2 * Math.PI * R;
  const onIt = !!steep && steep.inM < 10;
  // the ring fills up as the climb gets closer: empty at 500 m, full when you're on it
  const fillFrac = steep ? 1 - Math.min(steep.inM / 500, 1) : 0;
  const capped = !!steep && steep.peak * scale > maxI;

  if (compact)
    return (
      <div className="flex min-w-0 flex-1 flex-col justify-center gap-0.5 rounded-2xl bg-raised/70 px-3.5 py-3">
        <p className="text-[13px] font-medium text-haze">
          {!steep ? "Next steep climb" : onIt ? "On a steep climb" : "Next steep climb"}
        </p>
        {steep ? (
          <>
            <p className="text-[34px] leading-none font-extrabold tracking-[-0.03em] text-flame">
              {Math.round(steep.grade)}%
              <span className="ml-1.5 text-xs font-medium tracking-normal text-haze">avg</span>
            </p>
            <p className="mt-1 text-xs text-white">
              {onIt ? `${shortDist(steep.lengthM)} left` : `In ${shortDist(steep.inM)} · ${shortDist(steep.lengthM)} long`}
            </p>
            <p className="text-xs text-haze">
              Steepest {Math.round(steep.peak)}%{capped && ` · treadmill max ${signed(maxI, 0)}%`}
            </p>
          </>
        ) : (
          <p className="text-sm font-bold">None in the next km</p>
        )}
      </div>
    );

  if (!steep)
    return (
      <div className="flex flex-[1_1_240px] flex-col justify-center gap-1.5 rounded-3xl bg-raised p-5">
        <p className="text-[15px] font-medium text-haze">Next steep climb</p>
        <p className="text-[28px] leading-tight font-extrabold">None in the next km</p>
        <p className="text-sm text-haze">No stretch of {STEEP_GRADE}% or steeper coming up.</p>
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
            stroke="var(--color-flame)"
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={`${Math.max(fillFrac * C, 1)} ${C}`}
            className="motion-safe:transition-[stroke-dasharray] motion-safe:duration-1000 motion-safe:ease-linear"
            transform="rotate(-90 54 54)"
          />
        </svg>
        <span className="absolute inset-0 flex flex-col items-center justify-center leading-none">
          {onIt ? (
            <span className="text-lg font-extrabold text-flame">on it</span>
          ) : (
            <>
              <span className="text-[26px] font-extrabold">{shortDist(steep.inM).split(" ")[0]}</span>
              <span className="mt-1 text-xs text-haze">{shortDist(steep.inM).split(" ")[1]} away</span>
            </>
          )}
        </span>
      </div>
      <div className="min-w-0">
        <p className="text-[15px] font-medium text-haze">{onIt ? "You're on a steep climb" : "Next steep climb"}</p>
        <p className="text-[52px] leading-none font-extrabold tracking-[-0.03em] text-flame">
          {Math.round(steep.grade)}%
          <span className="ml-2 text-sm font-medium tracking-normal whitespace-nowrap text-haze">average</span>
        </p>
        <p className="mt-1.5 text-sm text-white">
          {onIt
            ? `${shortDist(steep.lengthM)} left`
            : `Starts in ${shortDist(steep.inM)} · ${shortDist(steep.lengthM)} long`}
        </p>
        <p className="text-sm text-haze">Steepest bit {Math.round(steep.peak)}%</p>
        {capped && <p className="text-sm text-haze">The treadmill tops out at {signed(maxI, 0)}%.</p>}
        {!onIt && ahead > 0 && <p className="text-sm text-haze">The incline starts rising {ahead} m before it.</p>}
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
 * The route's real grade for the next kilometre, one thin bar per sample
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
  const plotH = compact ? 56 : PLOT_H;
  const upH = plotH * (1 - downShare);
  const downH = plotH * downShare;
  const ticks = [0, 250, 500, 750, 1000];
  const labels = groups.map((_, k) => avgGrade(route, startM + k * BAR_M, startM + (k + 1) * BAR_M));
  const kmAvg = avgGrade(route, d, d + AHEAD_M);
  const shift = ((d - startM) / (count * BAR_M)) * 100; // % of the strip's own width
  const viewLabels = labels.slice(0, AHEAD_M / BAR_M);

  return (
    <div className={`flex flex-col ${compact ? "gap-2" : "gap-3"}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
        <p className={`font-bold ${compact ? "text-[13px]" : "text-[15px]"}`}>
          Grade ahead{" "}
          <span className="font-medium text-mist">
            {compact
              ? `· next km ${signed(kmAvg, 1)}%`
              : `· next 1 km averages ${signed(kmAvg, 1)}%, labels per 100 m`}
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
      <div
        role="img"
        aria-label={`Average grade in each 100 m of the next kilometre: ${viewLabels.map((g) => `${Math.round(g)}%`).join(", ")}. ${signed(kmAvg, 1)}% over the whole kilometre.`}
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
                <div className="flex flex-col justify-end" style={{ height: upH + 18 }}>
                  {label >= 0 && (
                    <span className="mb-1 text-center text-xs font-bold text-white">{Math.round(label)}%</span>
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
                  <div className="flex flex-col" style={{ height: downH + 18 }}>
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
                      <span className="mt-1 text-center text-xs font-bold text-white">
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
      <div aria-hidden="true" className="relative -mt-1 h-4 text-xs text-mist">
        {ticks.map((m) => (
          <span
            key={m}
            className={`absolute ${m === 0 ? "left-0 font-bold text-lime" : m === 1000 ? "right-0" : "-translate-x-1/2"}`}
            style={m > 0 && m < 1000 ? { left: `${(m / 1000) * 100}%` } : undefined}
          >
            {m === 0 ? "You" : m === 1000 ? "1 km" : `${m} m`}
          </span>
        ))}
      </div>
    </div>
  );
}
