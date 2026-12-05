import { useMemo } from "react";
import { km } from "~/lib/format";
import { findClimbs, nextWaypoint } from "~/lib/route-analysis";
import type { Snapshot, TrailRunner } from "~/lib/trail-runner";
import { btn } from "./ui";

const RATES = [1, 10, 60, 300];
/** stop this far before a jump target, so you see it coming */
const LEAD_M = 150;

/**
 * Debug controls on the run screen (debug mode, ?debug=1): a simulated speed,
 * a time multiplier, jumps and a scrubber, to go through a course without running.
 * They feed the same route position the treadmill and watch do.
 */
export function DebugPanel({ s, runner }: { s: Snapshot; runner: TrailRunner }) {
  const route = s.route!;
  const sim = s.sim!;
  const pos = s.routeDist;
  const climbs = useMemo(() => findClimbs(route), [route]);

  const aid = nextWaypoint(route, pos + LEAD_M);
  const climb = climbs.find((c) => c.startM > pos + LEAD_M + 5);
  const landmark = s.boss?.plan.landmarks.find((l) => l.d > pos + LEAD_M + 5);
  const jumps: { label: string; to: number }[] = [
    { label: "−1 km", to: pos - 1000 },
    { label: "+100 m", to: pos + 100 },
    { label: "+1 km", to: pos + 1000 },
    ...(aid ? [{ label: `Next aid: ${aid.name}`, to: aid.d - LEAD_M }] : []),
    ...(climb ? [{ label: `Next climb (${km(climb.startM, 1)} km)`, to: climb.startM - LEAD_M }] : []),
    ...(landmark ? [{ label: `Next: ${landmark.name}`, to: landmark.d - LEAD_M }] : []),
    { label: "200 m to finish", to: route.total - 200 },
    { label: "Finish", to: route.total },
  ];
  const chip = `${btn.secondary} h-10 px-4 text-sm bg-raised enabled:hover:bg-track`;

  return (
    <section
      aria-label="Debug controls"
      className="flex flex-col gap-4 rounded-[26px] border-2 border-dashed border-flame/70 bg-panel px-5.5 py-5"
    >
      <p className="flex flex-wrap items-center gap-2.5 text-[15px] font-medium text-mist">
        <span className="rounded-full bg-flame px-2.5 py-0.5 text-xs font-bold text-night">DEBUG</span>
        Simulated run · not saved to your library or bests, and can't be shared to Strava
      </p>

      <div className="flex flex-wrap gap-x-8 gap-y-4">
        <label className="flex min-w-[240px] flex-[1_1_280px] flex-col gap-2 text-sm text-haze">
          <span className="flex justify-between">
            Speed <strong className="text-white">{sim.speedKmh.toFixed(1)} km/h</strong>
          </span>
          <input
            type="range"
            min={0}
            max={25}
            step={0.5}
            value={sim.speedKmh}
            onChange={(e) => runner.setSim({ speedKmh: Number(e.target.value) })}
            className="accent-lime"
          />
        </label>
        <div className="flex flex-col gap-2 text-sm text-haze">
          <span>Time</span>
          <div role="radiogroup" aria-label="Time multiplier" className="flex rounded-full bg-night p-1">
            {RATES.map((r) => (
              <button
                key={r}
                type="button"
                role="radio"
                aria-checked={sim.rate === r}
                onClick={() => runner.setSim({ rate: r })}
                className={`h-8 cursor-pointer rounded-full px-3.5 text-[13px] font-semibold ${
                  sim.rate === r ? "bg-lime text-night" : "text-haze hover:text-white"
                }`}
              >
                {r}×
              </button>
            ))}
          </div>
        </div>
      </div>

      <label className="flex flex-col gap-2 text-sm text-haze">
        <span className="flex justify-between">
          Position <strong className="text-white">
            {km(pos)} / {km(route.total)} km
          </strong>
        </span>
        <input
          type="range"
          min={0}
          max={Math.round(route.total)}
          step={10}
          value={Math.round(pos)}
          onChange={(e) => runner.debugSeek(Number(e.target.value))}
          className="accent-lime"
        />
      </label>

      <div className="flex flex-wrap gap-2">
        {jumps.map((j) => (
          <button key={j.label} type="button" onClick={() => runner.debugSeek(j.to)} className={chip}>
            {j.label}
          </button>
        ))}
      </div>
    </section>
  );
}
