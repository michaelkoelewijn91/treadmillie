import { hms, km, num, pace, shortDist, signed } from "~/lib/format";
import { eleAt, gradeBars, nextWaypoint, STEEP_GRADE, steepAhead, summit } from "~/lib/route-analysis";
import type { Snapshot, TrailRunner } from "~/lib/trail-runner";
import {
  DistanceIcon,
  FlagIcon,
  GaugeIcon,
  HeartIcon,
  Logo,
  PauseIcon,
  PlayIcon,
  TreadmillIcon,
  WatchIcon,
} from "./icons";
import { gridSteps, ProfileChart } from "./ProfileChart";
import { RunSky } from "./scenes";
import { clampPct } from "./SetupView";
import { btn, Dot, Stat } from "./ui";

/** Keep a label that points at `left`% inside its box: left-aligned near the start, right-aligned near the end. */
export const anchorX = (left: number) => (left < 12 ? "-12px" : left > 88 ? "calc(-100% + 12px)" : "-50%");

const ZONE_NAMES = ["recovery", "easy", "steady", "hard", "max"];

/** Heart-rate zone 1–5 from % of max heart rate. */
export function hrZone(hr: number, maxHr: number) {
  const p = hr / maxHr;
  return p < 0.6 ? 1 : p < 0.7 ? 2 : p < 0.8 ? 3 : p < 0.9 ? 4 : 5;
}

export function RunView({ s, runner }: { s: Snapshot; runner: TrailRunner }) {
  const route = s.route!;
  const session = s.session!;
  const paused = session.state === "paused";
  const pos = s.routeDist;
  const ranM = pos - session.startDist;
  const avgMps = session.elapsedS > 0 ? ranM / session.elapsedS : 0;
  const finishS = session.elapsedS > 60 && avgMps > 0.3 ? session.elapsedS + (route.total - pos) / avgMps : null;
  const aid = nextWaypoint(route, pos);
  const steep = steepAhead(route, pos);
  const top = summit(route);
  const progress = Math.min(pos / route.total, 1);

  return (
    <div className="min-h-screen px-[clamp(16px,3vw,40px)] py-6">
      <div className="mx-auto flex max-w-[1360px] flex-col gap-4.5">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 flex-wrap items-center gap-x-3.5 gap-y-1">
            <Logo />
            <span className="text-[22px] font-extrabold tracking-[-0.01em]">Trailrunner</span>
            <span className="h-6 w-px bg-line" />
            <h1 className="text-base font-semibold">{route.name}</h1>
            <span className="text-[15px] text-mist">
              {km(route.total)} km · +{Math.round(route.ascent)} m
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={s.treadmillConnected ? undefined : runner.connectTreadmill}
              disabled={s.treadmillConnected}
              aria-label={s.treadmillConnected ? "Treadmill linked" : "Reconnect treadmill"}
              className="inline-flex h-11 items-center gap-2 rounded-full bg-panel px-4 text-sm font-medium enabled:cursor-pointer enabled:hover:bg-raised"
            >
              <TreadmillIcon className="text-lime" strokeWidth={2.4} />
              Treadmill
              <Dot on={s.treadmillConnected} />
            </button>
            {(s.watchConnected || s.activeSource === "watch") && (
              <button
                type="button"
                onClick={s.watchConnected ? undefined : runner.toggleWatch}
                disabled={s.watchConnected}
                aria-label={s.watchConnected ? "Watch linked" : "Reconnect watch"}
                className="inline-flex h-11 items-center gap-2 rounded-full bg-panel px-4 text-sm font-medium enabled:cursor-pointer enabled:hover:bg-raised"
              >
                <WatchIcon className="text-pink" strokeWidth={2.4} />
                {s.watch.battery !== undefined ? `Watch · ${s.watch.battery}%` : "Watch"}
                <Dot on={s.watchConnected} />
              </button>
            )}
            <button type="button" onClick={runner.endRun} className={`${btn.secondary} h-12 px-5.5 text-[15px]`}>
              End run
            </button>
            <button type="button" onClick={runner.togglePause} className={`${btn.primary} h-12 px-5.5 text-[15px]`}>
              {paused ? <PlayIcon /> : <PauseIcon />}
              {paused ? "Resume" : "Pause"}
            </button>
          </div>
        </header>

        {(paused || s.status.startsWith("Treadmill refused") || s.status.startsWith("Reconnect")) && (
          <p role="status" className="rounded-2xl bg-raised px-4 py-3 text-sm text-haze">
            {s.status || "Paused"}
          </p>
        )}

        {/* route stage */}
        <section aria-label="Route" className="relative h-[420px] overflow-hidden rounded-[32px] bg-deep">
          <RunSky />
          <div className="absolute top-6.5 left-8 z-[2]">
            <p className="text-[15px] font-medium text-mist">{paused ? "Paused at" : "Elapsed"}</p>
            <p className="text-[clamp(56px,7vw,88px)] leading-none font-extrabold tracking-[-0.035em]">
              {hms(session.elapsedS)}
            </p>
            <p className="mt-1.5 text-[15px] text-mist">
              {finishS ? `Finish ≈ ${hms(finishS)} at this pace` : "Finish time shows after a minute"}
            </p>
          </div>
          <div className="absolute top-7 right-7 z-[2] hidden gap-2.5 sm:flex">
            <span className="rounded-2xl bg-night px-3.5 py-2.5 text-sm text-mist">
              Elevation <strong className="font-bold text-white">{Math.round(eleAt(route, pos))} m</strong>
            </span>
            {aid && (
              <span className="rounded-2xl bg-night px-3.5 py-2.5 text-sm text-mist">
                Next aid <strong className="font-bold text-white">{km(aid.d - pos, 1)} km</strong>
              </span>
            )}
          </div>

          <div className="absolute inset-x-0 bottom-0 h-[270px]">
            <div className="absolute inset-x-0 top-0 bottom-[30px]">
              <ProfileChart
                route={route}
                posM={pos}
                highlight={steep ? [pos, pos + steep.inM + steep.lengthM] : null}
                grid
                look="run"
                padTop={50}
                padBottom={34}
                fill="#363b86"
                label={`Elevation profile; you are at ${km(pos, 1)} km of ${km(route.total, 1)} km${
                  steep ? `, ${shortDist(steep.inM)} before a ${Math.round(steep.grade)}% section` : ""
                }`}
                className="h-full"
              >
                {(geo) => {
                  const youTop = geo.top(eleAt(route, pos));
                  const youLeft = geo.left(pos);
                  return (
                    <>
                      {gridSteps(geo.lo, geo.hi).map((v) => (
                        <span
                          key={v}
                          className="absolute left-2.5 -translate-y-1/2 text-xs text-peri"
                          style={{ top: `${geo.top(v)}%` }}
                        >
                          {v} m
                        </span>
                      ))}
                      {route.waypoints.map((w) => (
                        <span
                          key={`${w.name}-${w.d}`}
                          className="absolute bottom-2 -translate-x-1/2 rounded-full bg-night px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap text-haze"
                          style={{ left: `${clampPct(geo.left(w.d))}%` }}
                        >
                          {w.name} · {km(w.d, 0)} km
                        </span>
                      ))}
                      {Math.abs(top.d - pos) > route.total * 0.06 && (
                        <span
                          className="absolute -translate-x-1/2 -translate-y-[140%] text-[13px] font-semibold whitespace-nowrap text-haze"
                          style={{ left: `${clampPct(geo.left(top.d))}%`, top: `${geo.top(top.ele)}%` }}
                        >
                          ▲ {Math.round(top.ele)} m
                        </span>
                      )}
                      <div
                        className="absolute size-6.5 -translate-1/2 rounded-full border-6 border-night bg-lime"
                        style={{ left: `${youLeft}%`, top: `${youTop}%` }}
                      />
                      <span
                        className="absolute rounded-full bg-lime px-3 py-1.5 text-[13px] font-bold whitespace-nowrap text-night"
                        style={{
                          left: `${youLeft}%`,
                          top: `${youTop}%`,
                          transform: `translate(${anchorX(youLeft)}, -175%)`,
                        }}
                      >
                        You · {km(pos)} km
                      </span>
                      {steep && (
                        <span
                          className="absolute rounded-full bg-flame px-3 py-1.5 text-[13px] font-bold whitespace-nowrap text-night"
                          style={{
                            left: `${clampPct(geo.left(pos + steep.inM))}%`,
                            top: `${Math.max(youTop - 10, 12)}%`,
                            transform: "translate(-20%, -230%)",
                          }}
                        >
                          {steep.inM < 10
                            ? `${Math.round(steep.grade)}% now`
                            : `${Math.round(steep.grade)}% in ${shortDist(steep.inM)}`}
                        </span>
                      )}
                    </>
                  );
                }}
              </ProfileChart>
            </div>
            <RunAxis totalM={route.total} />
          </div>
        </section>

        <div className="flex flex-wrap gap-4.5">
          <InclinePanel s={s} runner={runner} steep={steep} />
          <div className="grid min-w-0 flex-[1_1_520px] grid-cols-1 gap-4.5 sm:grid-cols-2">
            <Stat label="Speed" icon={<GaugeIcon />} value={(s.speedKmh ?? 0).toFixed(1)} unit="km/h">
              {pace(s.speedKmh)} /km pace
            </Stat>
            <HeartStat hr={s.heartRate} maxHr={num(s.settings.maxHr, 190)} />
            <Stat label="Distance" icon={<DistanceIcon />} value={km(ranM)} unit="km">
              {distanceNote(s)}
            </Stat>
            <Stat label="To go" icon={<FlagIcon />} value={km(Math.max(route.total - pos, 0))} unit="km">
              <div className="flex flex-col gap-1.5">
                <div className="h-2 overflow-hidden rounded-full bg-track">
                  <div className="h-full rounded-full bg-lime" style={{ width: `${progress * 100}%` }} />
                </div>
                <p>
                  {Math.round(progress * 100)}% done · +{Math.round(session.climbedM)} m climbed
                </p>
              </div>
            </Stat>
          </div>
        </div>
      </div>
    </div>
  );
}

function distanceNote(s: Snapshot): string {
  const sess = s.session!;
  const other = s.activeSource === "treadmill" ? sess.watchM : sess.treadmillM;
  const otherName = s.activeSource === "treadmill" ? "watch" : "treadmill";
  return `From ${s.activeSource}` + (other !== undefined ? ` · ${otherName} ${km(other)}` : "");
}

/** Km labels in the dark band under the run profile. */
function RunAxis({ totalM }: { totalM: number }) {
  const totalKm = totalM / 1000;
  const step = [0.5, 1, 2, 5, 10, 20, 50, 100].find((x) => totalKm / x <= 5) ?? 100;
  const ticks: number[] = [];
  for (let k = step; k < totalKm - step * 0.4; k += step) ticks.push(k);
  return (
    <div aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[30px] bg-night text-[13px] font-medium text-mist">
      <span className="absolute top-1/2 left-5.5 -translate-y-1/2">0 km</span>
      {ticks.map((k) => (
        <span key={k} className="absolute top-1/2 -translate-1/2" style={{ left: `${(k / totalKm) * 100}%` }}>
          {k}
        </span>
      ))}
      <span className="absolute top-1/2 right-5.5 -translate-y-1/2">{totalKm.toFixed(1)} km</span>
    </div>
  );
}

function HeartStat({ hr, maxHr }: { hr: number | undefined; maxHr: number }) {
  const zone = hr ? hrZone(hr, maxHr) : null;
  return (
    <Stat
      label="Heart rate"
      icon={<HeartIcon className="text-pink" />}
      value={hr ?? "–"}
      unit="bpm"
      valueClass="text-pink"
    >
      <div className="flex flex-col gap-1.5">
        <div aria-hidden="true" className="flex h-2 gap-[3px]">
          {[1, 2, 3, 4, 5].map((z) => (
            <span key={z} className={`flex-1 rounded ${z === zone ? "bg-pink" : "bg-track"}`} />
          ))}
        </div>
        <p>{zone ? `Zone ${zone} of 5 · ${ZONE_NAMES[zone - 1]}` : "No heart rate yet"}</p>
      </div>
    </Stat>
  );
}

function InclinePanel({
  s,
  runner,
  steep,
}: {
  s: Snapshot;
  runner: TrailRunner;
  steep: ReturnType<typeof steepAhead>;
}) {
  const route = s.route!;
  const now = s.treadmill.inclinePct ?? s.targetIncline ?? 0;
  const grade = s.currentGrade ?? route.grade[0];
  const step = Math.max(s.incRange.step, 0.5);
  const bars = gradeBars(route, s.routeDist);
  const barMax = Math.max(STEEP_GRADE, ...bars.map(Math.abs));
  const ahead = num(s.settings.ahead, 0);
  const canControl = s.treadmillCanControl;
  // triangle heights: 20 % fills the 44 px box
  const tri = (g: number) => 54 - Math.min(Math.max(g, 0) / 20, 1) * 44;

  return (
    <section
      aria-label="Incline"
      className="flex min-w-0 flex-[1.1_1_560px] flex-col gap-4.5 rounded-[30px] bg-panel px-6.5 py-6"
    >
      <div className="flex flex-wrap items-stretch gap-6">
        <div className="flex flex-[1_1_230px] flex-col gap-1.5">
          <p className="text-[15px] font-medium text-mist">
            Incline now <span className="text-peri">· route {grade.toFixed(1)}%</span>
          </p>
          <div className="flex items-end gap-4">
            <p className="text-[clamp(64px,7vw,92px)] leading-[0.92] font-extrabold tracking-[-0.04em] text-lime">
              {signed(now, 1)}
              <span className="text-[38px]">%</span>
            </p>
            <svg width="96" height="56" viewBox="0 0 96 56" aria-hidden="true" className="mb-2">
              <path d={`M2 54 L94 54 L94 ${tri(now)} Z`} fill="var(--color-lime)" />
              <path
                d={`M2 54 L94 54 L94 ${tri(grade)} Z`}
                fill="none"
                stroke="var(--color-flame)"
                strokeWidth="2.5"
                strokeDasharray="4 4"
              />
            </svg>
          </div>
          <div className="mt-auto flex items-center gap-2.5 pt-2.5">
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
              {!canControl
                ? "Read-only treadmill"
                : s.inclineAuto
                  ? "Auto · following route"
                  : `Manual ${signed(s.targetIncline ?? now, 1)}% · back to auto`}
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
        <SteepCard steep={steep} ahead={ahead} />
      </div>
      <div className="flex flex-col gap-2">
        <div className="flex justify-between text-[13px] text-mist">
          <span>Next 1 km</span>
          <span>+500 m</span>
          <span>+1 km</span>
        </div>
        <div
          role="img"
          aria-label={`Grade over the next kilometre, from ${bars[0].toFixed(0)}% to ${bars[bars.length - 1].toFixed(0)}%, steepest ${Math.max(...bars).toFixed(0)}%`}
          className="flex h-11 items-end gap-1"
        >
          {bars.map((g, k) => (
            <span
              key={k}
              className={`flex-1 rounded-[5px] ${g >= STEEP_GRADE ? "bg-flame" : k < 3 ? "bg-lime" : "bg-track"} ${g < 0 ? "opacity-60" : ""}`}
              style={{ height: `${Math.max((Math.abs(g) / barMax) * 100, 8)}%` }}
            />
          ))}
        </div>
      </div>
    </section>
  );
}

function SteepCard({ steep, ahead }: { steep: ReturnType<typeof steepAhead>; ahead: number }) {
  const R = 46;
  const C = 2 * Math.PI * R;
  // the ring fills up as the climb gets closer (full at 0 m, empty at 500 m)
  const fillFrac = steep ? 1 - Math.min(steep.inM / 500, 1) : 0;
  return (
    <div className="flex flex-[1_1_230px] items-center gap-4.5 rounded-3xl bg-raised p-4.5">
      <div className="relative size-27 flex-none">
        <svg width="108" height="108" viewBox="0 0 108 108" aria-hidden="true">
          <circle cx="54" cy="54" r={R} fill="none" stroke="var(--color-track)" strokeWidth="10" />
          {steep && (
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
          )}
        </svg>
        <span className="absolute inset-0 flex flex-col items-center justify-center leading-none">
          {steep && steep.inM < 10 ? (
            <span className="text-lg font-extrabold text-flame">now</span>
          ) : steep ? (
            <>
              <span className="text-[26px] font-extrabold">
                {steep.inM < 1000 ? Math.round(steep.inM / 10) * 10 : (steep.inM / 1000).toFixed(1)}
              </span>
              <span className="mt-0.5 text-xs text-haze">{steep.inM < 1000 ? "metres" : "km"}</span>
            </>
          ) : (
            <span className="text-xs text-haze">clear</span>
          )}
        </span>
      </div>
      {steep ? (
        <div>
          <p className="text-[15px] font-medium text-haze">{steep.inM < 10 ? "You're on" : "Then"}</p>
          <p className="text-[58px] leading-none font-extrabold tracking-[-0.03em] text-flame">
            {Math.round(steep.grade)}%
          </p>
          <p className="mt-1.5 text-sm text-haze">
            {steep.inM < 10 ? `${shortDist(steep.lengthM)} to go` : `for ${shortDist(steep.lengthM)}`}
            {ahead > 0 && steep.inM >= 10 && ` · ramps ${ahead} m early`}
          </p>
        </div>
      ) : (
        <div>
          <p className="text-[15px] font-medium text-haze">Next 1 km</p>
          <p className="text-[28px] leading-tight font-extrabold">No steep climbs</p>
          <p className="mt-1.5 text-sm text-haze">Nothing over {STEEP_GRADE}% coming up</p>
        </div>
      )}
    </div>
  );
}
