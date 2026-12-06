import { useEffect, useState, useSyncExternalStore } from "react";
import { NO_BLUETOOTH_MSG } from "~/lib/bluetooth";
import { distAtTime } from "~/lib/bosses";
import { hms, km, pace, shortDist, signed } from "~/lib/format";
import { eleAt, nextWaypoint, steepAhead, summit } from "~/lib/route-analysis";
import { routeKey, type Snapshot, type Inclinist } from "~/lib/inclinist";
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
import { zoneOf, type HrZones } from "~/lib/hr-zones";
import { loadStage, loadVideo, storeStage, storeVideo, type StoredStage } from "~/lib/storage";
import { BossChips, BossHud } from "./Boss";
import { DebugPanel } from "./DebugPanel";
import type { FlyoverMarker } from "./Flyover";
import { FlyoverStage } from "./FlyoverStage";
import { InclinePanel } from "./InclinePanel";
import { gridSteps, ProfileChart } from "./ProfileChart";
import { RunSky } from "./scenes";
import { clampPct } from "./SetupView";
import { btn, Dot, Stat } from "./ui";
import { VideoStage } from "./VideoStage";
import { CountUp } from "./motion";
import { ZONE_NAMES } from "./ZonesDialog";

/** Wide enough for the full-screen run map with everything laid over it. */
const WIDE = "(min-width: 1180px)";
const subscribeWide = (on: () => void) => {
  const mq = window.matchMedia(WIDE);
  mq.addEventListener("change", on);
  return () => mq.removeEventListener("change", on);
};
const useWide = () =>
  useSyncExternalStore(
    subscribeWide,
    () => window.matchMedia(WIDE).matches,
    () => false,
  );

/** Moves a marker smoothly from one once-a-second position to the next. */
const GLIDE = "motion-safe:transition-[left,top] motion-safe:duration-1000 motion-safe:ease-linear";

/** Keep a label that points at `left`% inside its box: left-aligned near the start, right-aligned near the end. */
export const anchorX = (left: number) => (left < 12 ? "-12px" : left > 88 ? "calc(-100% + 12px)" : "-50%");

export function RunView({ s, runner }: { s: Snapshot; runner: Inclinist }) {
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
  const [stage, setStageState] = useState(loadStage);
  const setStage = (st: StoredStage) => {
    setStageState(st);
    storeStage(st);
  };
  const is3d = stage.view === "3d";
  const isVideo = stage.view === "video";
  /** 3D and Video fill the stage edge to edge; Profile draws the chart in the lower part */
  const fullStage = is3d || isVideo;
  const [videoUrl, setVideoUrl] = useState(() => loadVideo(routeKey(route)));
  const wide = useWide();
  // other runners for the 3D view: the boss climb's pro ghost
  const others: FlyoverMarker[] = s.boss
    ? [
        {
          id: "ghost",
          d: distAtTime(route, s.boss.plan.ghost, s.boss.carriedS + session.elapsedS),
          label: "Ghost",
          color: "#ffd34d",
        },
      ]
    : [];
  // start at the top: the start button sits at the bottom of the long setup page
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  const header = (
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex min-w-0 flex-wrap items-center gap-x-3.5 gap-y-1">
        <Logo />
        <span className="text-[22px] font-extrabold tracking-[-0.01em]">Inclinist</span>
        <span className="h-6 w-px bg-line" />
        <h1 className="text-base font-semibold">{route.name}</h1>
        {session.debug && (
          <span className="rounded-full bg-flame px-2.5 py-0.5 text-xs font-bold text-night">DEBUG</span>
        )}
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
        <button
          type="button"
          onClick={s.watchConnected ? undefined : runner.toggleWatch}
          disabled={s.watchConnected}
          aria-label={s.watchConnected ? "Watch linked" : "Connect watch"}
          className="inline-flex h-11 items-center gap-2 rounded-full bg-panel px-4 text-sm font-medium enabled:cursor-pointer enabled:hover:bg-raised"
        >
          <WatchIcon className="text-pink" strokeWidth={2.4} />
          {s.watch.battery !== undefined ? `Watch · ${s.watch.battery}%` : "Watch"}
          <Dot on={s.watchConnected} />
        </button>
        <button type="button" onClick={runner.endRun} className={`${btn.secondary} h-12 px-5.5 text-[15px]`}>
          End run
        </button>
        <button type="button" onClick={runner.togglePause} className={`${btn.primary} h-12 px-5.5 text-[15px]`}>
          {paused ? <PlayIcon /> : <PauseIcon />}
          {paused ? "Resume" : "Pause"}
        </button>
      </div>
    </header>
  );
  const showStatus =
    paused ||
    s.status.startsWith("Treadmill refused") ||
    s.status.startsWith("Reconnect") ||
    s.status.startsWith("Watch") ||
    s.status.startsWith('Start "Virtual Run"') ||
    s.status === NO_BLUETOOTH_MSG;
  const statusMsg = (className: string) =>
    showStatus && (
      <p role="status" className={`rounded-2xl px-4 py-3 text-sm text-haze ${className}`}>
        {s.status || "Paused"}
      </p>
    );
  const flyover = (
    <FlyoverStage
      route={route}
      posM={pos}
      speedKmh={session.debug && s.sim ? (s.speedKmh ?? 0) * s.sim.rate : s.speedKmh}
      moving={!paused}
      stage={stage}
      onStage={setStage}
      markers={others}
    />
  );
  const video = (
    <VideoStage
      route={route}
      posM={pos}
      url={videoUrl}
      onUrl={(u) => {
        setVideoUrl(u);
        storeVideo(routeKey(route), u);
      }}
      playing={!paused}
      sound={!stage.videoMuted}
      onSound={(on) => setStage({ ...stage, videoMuted: !on })}
    />
  );
  const stageView = is3d ? flyover : isVideo ? video : <RunSky />;
  const viewToggle = (
    <div role="radiogroup" aria-label="Route view" className="flex rounded-full bg-night/85 p-1">
      {(["profile", "3d", "video"] as const).map((v) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={stage.view === v}
          onClick={() => setStage({ ...stage, view: v })}
          className={`h-8 cursor-pointer rounded-full px-3.5 text-[13px] font-semibold transition-colors ${
            stage.view === v ? "bg-lime text-night" : "text-haze hover:text-white"
          }`}
        >
          {v === "3d" ? "3D" : v === "video" ? "Video" : "Profile"}
        </button>
      ))}
    </div>
  );
  const elevChips = (
    <>
      <span className="rounded-2xl bg-night px-3.5 py-2.5 text-sm text-mist">
        Elevation <strong className="font-bold text-white">{Math.round(eleAt(route, pos))} m</strong>
      </span>
      {aid && (
        <span className="rounded-2xl bg-night px-3.5 py-2.5 text-sm text-mist">
          Next aid <strong className="font-bold text-white">{km(aid.d - pos, 1)} km</strong>
        </span>
      )}
    </>
  );
  const profileStage = (className: string) => (
    <div className={className}>
      <div className="absolute inset-x-0 top-0 bottom-[30px]">
        <ProfileChart
          route={route}
          posM={pos}
          highlight={steep ? [pos, pos + steep.inM + steep.lengthM] : null}
          grid
          look="run"
          padTop={50}
          padBottom={34}
          fill="var(--color-profile)"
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
                    style={{
                      left: `${clampPct(geo.left(top.d))}%`,
                      top: `${geo.top(top.ele)}%`,
                    }}
                  >
                    ▲ {Math.round(top.ele)} m
                  </span>
                )}
                {/* both glide between the once-a-second updates, like the Grade ahead strip */}
                <div
                  className={`you-pulse absolute size-6.5 -translate-1/2 rounded-full border-6 border-night bg-lime ${GLIDE}`}
                  style={{ left: `${youLeft}%`, top: `${youTop}%` }}
                />
                <span
                  className={`absolute rounded-full bg-lime px-3 py-1.5 text-[13px] font-bold whitespace-nowrap text-night ${GLIDE}`}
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
  );
  const stats = (overlay: boolean) => (
    <>
      <Stat variant={overlay ? "overlay" : "panel"} label="Speed" icon={<GaugeIcon />} value={<CountUp value={s.speedKmh ?? 0} format={(n) => n.toFixed(1)} />} unit="km/h">
        {pace(s.speedKmh)} /km pace
      </Stat>
      <HeartStat overlay={overlay} hr={s.heartRate} zones={s.settings.hrZones} />
      <Stat variant={overlay ? "overlay" : "panel"} label="Distance" icon={<DistanceIcon />} value={<CountUp value={ranM} format={(n) => km(n)} ms={900} />} unit="km">
        {distanceNote(s)}
      </Stat>
      <Stat variant={overlay ? "overlay" : "panel"} label="To go" icon={<FlagIcon />} value={<CountUp value={Math.max(route.total - pos, 0)} format={(n) => km(n)} ms={900} />} unit="km">
        <div className="flex flex-col gap-1.5">
          <div className="h-2 overflow-hidden rounded-full bg-track">
            <div
              className="h-full rounded-full bg-lime motion-safe:transition-[width] motion-safe:duration-1000 motion-safe:ease-linear"
              style={{ width: `${progress * 100}%` }}
            />
          </div>
          <p>
            {Math.round(progress * 100)}% done · +{Math.round(session.climbedM)} m climbed
          </p>
        </div>
      </Stat>
    </>
  );

  if (wide)
    // the route fills the screen and everything else floats on it: clock and
    // numbers on the left, boss and route chips in the middle, incline on the right
    return (
      <>
        <div className={`relative h-dvh min-h-[680px] overflow-hidden bg-deep ${isVideo ? "video-run" : ""}`}>
          {stageView}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 z-[1] h-80 bg-linear-to-b from-night/85 via-night/45 to-transparent"
          />
          {!fullStage && profileStage("absolute inset-x-0 bottom-0 z-[1] h-[40%]")}
          <div className="absolute inset-x-0 top-0 z-[4] px-8 pt-5">{header}</div>

          <div className="pointer-events-none absolute top-[100px] left-8 z-[3] flex w-[360px] flex-col gap-4">
            <div>
              <p className="text-[15px] font-medium text-mist">{paused ? "Paused at" : "Elapsed"}</p>
              <p className="text-[76px] leading-none font-extrabold tracking-[-0.035em]">{hms(session.elapsedS)}</p>
              <p className="mt-1.5 text-[15px] text-mist">
                {finishS ? `Finish ≈ ${hms(finishS)} at this pace` : "Finish time shows after a minute"}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2.5">{stats(true)}</div>
          </div>

          <div className="pointer-events-none absolute top-[100px] right-[446px] left-[424px] z-[3] flex flex-col items-center gap-2.5">
            {statusMsg("bg-night/85 backdrop-blur-md")}
            {s.boss && <BossHud s={s} besideSwitch={false} />}
            <div className="flex flex-wrap justify-center gap-2">
              {s.boss && <BossChips s={s} />}
              {elevChips}
            </div>
          </div>

          <div className="absolute top-[100px] right-8 z-[3] flex w-[390px] flex-col items-end gap-3">
            {viewToggle}
            <InclinePanel s={s} runner={runner} overlay />
          </div>
        </div>
        {session.debug && s.sim && (
          <div className="px-8 py-6">
            <DebugPanel s={s} runner={runner} />
          </div>
        )}
      </>
    );

  return (
    <div className="min-h-screen px-[clamp(16px,3vw,40px)] py-6">
      <div className="mx-auto flex max-w-[1360px] flex-col gap-4.5">
        {header}

        {statusMsg("bg-raised")}

        {/* route stage */}
        <section
          aria-label="Route"
          className={`relative overflow-hidden rounded-[32px] bg-deep ${isVideo ? "video-run" : ""} ${
            fullStage ? "h-[clamp(460px,64vh,640px)]" : s.boss ? "h-[600px] sm:h-[540px] lg:h-[480px]" : "h-[420px]"
          }`}
        >
          {stageView}
          {s.boss && fullStage && (
            // a deeper shade behind the boss strip, timer and chips
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 z-[1] h-80 bg-linear-to-b from-night/70 via-night/35 to-transparent"
            />
          )}
          <div
            className={`pointer-events-none absolute z-[2] flex flex-col ${
              s.boss
                ? "inset-x-4 top-4 gap-3 sm:inset-x-6 sm:top-6"
                : "top-[76px] left-6 sm:top-6.5 sm:left-8"
            }`}
          >
            {s.boss && <BossHud s={s} />}
            <div className={s.boss ? "sm:px-2" : ""}>
              <p className="text-[15px] font-medium text-mist">{paused ? "Paused at" : "Elapsed"}</p>
              <p
                className={`leading-none font-extrabold tracking-[-0.035em] ${
                  s.boss ? "text-[clamp(44px,6vw,76px)]" : "text-[clamp(56px,7vw,88px)]"
                }`}
              >
                {hms(session.elapsedS)}
              </p>
              <p className={`mt-1.5 text-mist ${s.boss ? "text-sm sm:text-[15px]" : "text-[15px]"}`}>
                {finishS ? `Finish ≈ ${hms(finishS)} at this pace` : "Finish time shows after a minute"}
              </p>
            </div>
            {s.boss && (
              <div className="flex flex-wrap gap-1.5 sm:px-2 lg:hidden">
                <BossChips s={s} compact />
              </div>
            )}
          </div>
          <div className="absolute top-6 right-5 z-[3] flex flex-col items-end gap-2.5 sm:top-7 sm:right-7">
            {viewToggle}
          </div>
          <div
            className={`pointer-events-none absolute right-7 z-[2] hidden gap-2.5 sm:flex ${
              s.boss ? "top-[84px] flex-col items-end" : "top-[76px]"
            }`}
          >
            {s.boss && (
              <div className="hidden flex-col items-end gap-2.5 text-mist lg:flex">
                <BossChips s={s} />
              </div>
            )}
            {elevChips}
          </div>

          {!fullStage && profileStage("absolute inset-x-0 bottom-0 h-[270px]")}
        </section>

        <div className="flex flex-wrap gap-4.5">
          <InclinePanel s={s} runner={runner} />
          <div className="grid min-w-0 flex-[1_1_520px] grid-cols-1 gap-4.5 sm:grid-cols-2">
            {stats(false)}
          </div>
        </div>

        {session.debug && s.sim && <DebugPanel s={s} runner={runner} />}
      </div>
    </div>
  );
}

function distanceNote(s: Snapshot): string {
  const sess = s.session!;
  if (sess.debug) return `Simulated · ${s.sim?.rate ?? 1}× time`;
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

function HeartStat({ hr, zones, overlay = false }: { hr: number | undefined; zones: HrZones | null; overlay?: boolean }) {
  const zone = hr && zones ? zoneOf(hr, zones) : null;
  return (
    <Stat
      variant={overlay ? "overlay" : "panel"}
      label="Heart rate"
      icon={<HeartIcon className="text-pink" />}
      value={hr ?? "–"}
      unit="bpm"
      valueClass="text-pink"
    >
      {zones ? (
        <div className="flex flex-col gap-1.5">
          <div aria-hidden="true" className="flex h-2 gap-[3px]">
            {[1, 2, 3, 4, 5].map((z) => (
              <span key={z} className={`flex-1 rounded ${z === zone ? "bg-pink" : "bg-track"}`} />
            ))}
          </div>
          <p>
            {zone === null
              ? "No heart rate yet"
              : zone === 0
                ? "Below zone 1"
                : `Zone ${zone} of 5 · ${ZONE_NAMES[zone - 1].toLowerCase()}`}
          </p>
        </div>
      ) : (
        !hr && "No heart rate yet"
      )}
    </Stat>
  );
}
