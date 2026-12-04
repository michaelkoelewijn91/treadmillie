import { num, shortDist, signed } from "~/lib/format";
import { gradeAt } from "~/lib/gpx";
import { gradeBars, STEEP_GRADE, type SteepSection } from "~/lib/route-analysis";
import type { Snapshot, TrailRunner } from "~/lib/trail-runner";

// The run screen's incline panel: what the treadmill is doing and why,
// the next steep climb, and the grade over the next kilometre.

const AHEAD_M = 1000;
const BAR_M = 100;

export function InclinePanel({ s, runner, steep }: { s: Snapshot; runner: TrailRunner; steep: SteepSection | null }) {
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
      className="flex min-w-0 flex-[1.1_1_560px] flex-col gap-5 rounded-[30px] bg-panel px-6.5 py-6"
    >
      <div className="flex flex-wrap items-stretch gap-6">
        <div className="flex flex-[1_1_240px] flex-col gap-1.5">
          <p className="text-[15px] font-medium text-mist">Treadmill incline</p>
          <p className="text-[clamp(64px,7vw,92px)] leading-[0.92] font-extrabold tracking-[-0.04em] text-lime">
            {signed(now, 1)}
            <span className="text-[38px]">%</span>
          </p>
          <p className="mt-1 text-sm text-haze">
            Route under your feet: <strong className="font-bold text-white">{signed(routeHere, 1)}%</strong>
          </p>
          <p className="text-sm text-mist">{why}</p>
          <div className="mt-auto flex items-center gap-2.5 pt-3">
            <button
              type="button"
              aria-label={`Lower incline by ${step}%`}
              disabled={!canControl}
              onClick={() => runner.nudgeIncline(-step)}
              className="size-11.5 flex-none cursor-pointer rounded-full bg-raised text-[22px] font-bold enabled:hover:bg-track disabled:cursor-not-allowed disabled:opacity-45"
            >
              −
            </button>
            <button
              type="button"
              aria-pressed={s.inclineAuto}
              disabled={!canControl || s.inclineAuto}
              onClick={runner.setInclineAuto}
              className={`inline-flex h-11.5 flex-1 items-center justify-center gap-2 rounded-full border-2 text-sm font-bold ${
                s.inclineAuto ? "border-lime text-lime" : "cursor-pointer border-track text-white hover:border-peri"
              } disabled:cursor-default`}
            >
              <span className={`size-2 rounded-full ${s.inclineAuto ? "bg-lime" : "bg-flame"}`} />
              {!canControl ? "Read-only treadmill" : s.inclineAuto ? "Auto · following route" : "Manual · back to auto"}
            </button>
            <button
              type="button"
              aria-label={`Raise incline by ${step}%`}
              disabled={!canControl}
              onClick={() => runner.nudgeIncline(step)}
              className="size-11.5 flex-none cursor-pointer rounded-full bg-raised text-[22px] font-bold enabled:hover:bg-track disabled:cursor-not-allowed disabled:opacity-45"
            >
              +
            </button>
          </div>
        </div>
        <SteepCard steep={steep} ahead={canControl && s.inclineAuto ? ahead : 0} maxI={maxI} scale={scale} />
      </div>
      <GradeAhead bars={gradeBars(route, s.routeDist, AHEAD_M, AHEAD_M / BAR_M)} />
    </section>
  );
}

function SteepCard({
  steep,
  ahead,
  maxI,
  scale,
}: {
  steep: SteepSection | null;
  ahead: number;
  maxI: number;
  scale: number;
}) {
  const R = 46;
  const C = 2 * Math.PI * R;
  const onIt = !!steep && steep.inM < 10;
  // the ring fills up as the climb gets closer: empty at 500 m, full when you're on it
  const fillFrac = steep ? 1 - Math.min(steep.inM / 500, 1) : 0;
  const capped = !!steep && steep.peak * scale > maxI;

  if (!steep)
    return (
      <div className="flex flex-[1_1_240px] flex-col justify-center gap-1.5 rounded-3xl bg-raised p-5">
        <p className="text-[15px] font-medium text-haze">Next steep climb</p>
        <p className="text-[28px] leading-tight font-extrabold">None in the next km</p>
        <p className="text-sm text-haze">Nothing averaging {STEEP_GRADE}% or more coming up.</p>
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
          {Math.round(steep.grade)}%<span className="ml-2 text-sm font-medium tracking-normal text-haze">average</span>
        </p>
        <p className="mt-1.5 text-sm text-white">
          {onIt
            ? `${shortDist(steep.lengthM)} left`
            : `Starts in ${shortDist(steep.inM)} · ${shortDist(steep.lengthM)} long`}
          {steep.peak >= steep.grade + 2 && ` · up to ${Math.round(steep.peak)}%`}
        </p>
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

/** Bar per 100 m for the next kilometre, with its grade written on it. */
function GradeAhead({ bars }: { bars: number[] }) {
  const up = Math.max(STEEP_GRADE + 2, ...bars);
  const down = Math.max(0, ...bars.map((g) => -g));
  const downShare = down > 0 ? Math.max(0.25, down / (up + down)) : 0;
  const upH = PLOT_H * (1 - downShare);
  const downH = PLOT_H * downShare;
  const steepest = Math.max(...bars);
  const ticks = [0, 250, 500, 750, 1000];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
        <p className="text-[15px] font-bold">
          Grade ahead <span className="font-medium text-mist">· average per 100 m, next 1 km</span>
        </p>
        <ul className="flex flex-wrap gap-x-3.5 gap-y-1 text-xs text-haze" aria-label="Colours">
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
        aria-label={`Grade over the next kilometre in 100 m steps: ${bars.map((g) => `${Math.round(g)}%`).join(", ")}. Steepest ${Math.round(steepest)}%.`}
        className="flex gap-1"
      >
        {bars.map((g, k) => {
          const b = band(g);
          const h = g >= 0 ? Math.max((g / up) * upH, 3) : Math.max((-g / down) * downH, 3);
          return (
            <div key={k} className="flex min-w-0 flex-1 flex-col items-stretch">
              <div className="flex flex-col justify-end" style={{ height: upH + 18 }}>
                {g >= 0 && (
                  <>
                    <span className="mb-1 text-center text-xs font-bold text-white">{Math.round(g)}%</span>
                    <span className={`rounded-t-[5px] ${b.bar}`} style={{ height: h }} />
                  </>
                )}
              </div>
              <span className={`h-0.5 ${k === 0 ? "bg-lime" : "bg-line"}`} />
              {down > 0 && (
                <div className="flex flex-col" style={{ height: downH + 18 }}>
                  {g < 0 && (
                    <>
                      <span className={`rounded-b-[5px] ${b.bar}`} style={{ height: h }} />
                      <span className="mt-1 text-center text-xs font-bold text-white">{signed(Math.round(g))}%</span>
                    </>
                  )}
                </div>
              )}
            </div>
          );
        })}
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
