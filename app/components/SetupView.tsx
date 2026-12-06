import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { km, signed } from "~/lib/format";
import { capWarnings, estimateHours, summit } from "~/lib/route-analysis";
import {
  routeKey,
  scaleFactor,
  type Settings,
  type Snapshot,
  type SourceSetting,
  type Inclinist,
} from "~/lib/inclinist";
import {
  ArrowRightIcon,
  CheckIcon,
  ChevronDownIcon,
  Logo,
  PlayIcon,
  RouteIcon,
  TreadmillIcon,
  VideoIcon,
  WarningIcon,
  WatchIcon,
} from "./icons";
import { loadOpen, loadStage, loadVideo, storeOpen, storeStage, storeVideo } from "~/lib/storage";
import { parseYouTubeId } from "~/lib/youtube";
import type { GpxRoute } from "~/lib/gpx";
import { BossIntroCard, BossTowersButton, clock } from "./Boss";
import { LogPanel } from "./LogPanel";
import { RouteLibraryButton } from "./RouteLibrary";
import { RoutePacksButton } from "./RoutePacks";
import { KmAxis, ProfileChart } from "./ProfileChart";
import { SetupScene } from "./scenes";
import { btn, Chip, FileButton, Strong } from "./ui";
import { ZonesSetting } from "./ZonesDialog";

/** "tonight's" at night, "today's" while it's light, switched by CSS so it never flashes. */
const Tonight = ({ cap = false }: { cap?: boolean }) => (
  <>
    <span className="sky-night">{cap ? "Tonight's" : "tonight's"}</span>
    <span className="sky-lit">{cap ? "Today's" : "today's"}</span>
  </>
);

const GPX_ACCEPT = ".gpx,application/gpx+xml";

export function SetupView({ s, runner }: { s: Snapshot; runner: Inclinist }) {
  const route = s.route;
  const canStart = !!route && (s.treadmillCanControl || s.watchConnected || !!s.sim);
  const ready = [s.treadmillConnected, s.watchConnected, !!route].filter(Boolean).length;
  const [routeOpen, toggleRoute] = useOpen("route", true);

  return (
    <div className="min-h-screen px-[clamp(16px,3vw,40px)] py-6.5">
      <div className="mx-auto flex max-w-[1360px] flex-wrap items-stretch gap-6">
        {/* hero */}
        <section className="relative min-h-[560px] min-w-0 flex-[1_1_460px] overflow-hidden rounded-[32px] bg-hero p-10 lg:min-h-[848px]">
          <SetupScene />
          <div className="relative flex items-center gap-3">
            <Logo size={34} />
            <span className="text-[22px] font-extrabold">Inclinist</span>
          </div>
          <h1 className="relative mt-14 text-[clamp(44px,5vw,64px)] leading-none font-extrabold tracking-[-0.03em] [overflow-wrap:anywhere]">
            {route && s.boss ? (
              <>
                <Tonight cap /> boss:
                <br />
                <span className="text-flame">{s.boss.def.name}.</span>
              </>
            ) : route ? (
              <>
                <Tonight cap /> stage:
                <br />
                <span className="text-lime">{route.name}.</span>
              </>
            ) : (
              <>
                Pick <Tonight />
                <br />
                <span className="text-lime">stage.</span>
              </>
            )}
          </h1>
          <p className="relative mt-4.5 max-w-[380px] text-lg leading-[1.45] text-haze [[data-sky=day]_&]:text-white">
            Load a route, link your gear, and the treadmill climbs with you.
          </p>
          {route && (
            <div className="relative mt-7 flex flex-wrap gap-2.5">
              <Chip>
                <Strong>{km(route.total)}</Strong> km
              </Chip>
              <Chip>
                <Strong>+{Math.round(route.ascent)}</Strong> m up
              </Chip>
              <Chip>
                est. <Strong>{hoursRange(estimateHours(route))}</Strong>
              </Chip>
            </div>
          )}
        </section>

        {/* checklist */}
        <section className="flex min-w-0 flex-[1.3_1_520px] flex-col gap-4">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-[30px] font-extrabold tracking-[-0.02em]">Pre-run check</h2>
            <span
              className={`inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-sm font-semibold transition-colors duration-500 ${ready === 3 ? "bg-lime text-night" : "bg-panel text-haze"}`}
            >
              {ready === 3 && <CheckIcon size={14} className="pop" />}
              <span key={ready} className={`inline-block ${ready > 0 ? "pop" : ""}`}>
                {ready}
              </span>{" "}
              of 3 ready
            </span>
          </div>

          {s.status && (
            <p role="status" className="rounded-2xl bg-raised px-4 py-3 text-sm text-haze">
              {s.status}
            </p>
          )}

          <div className="flex flex-wrap gap-4">
            <DeviceCard
              icon={<TreadmillIcon size={24} className="text-lime" />}
              name="Treadmill"
              detail={
                s.treadmillConnected
                  ? `FTMS · ${signed(s.incRange.min, 0)} to ${s.incRange.max}%${s.treadmillCanControl ? "" : " · read-only"}`
                  : "Any FTMS treadmill"
              }
              linked={s.treadmillConnected}
              onConnect={runner.connectTreadmill}
              onDisconnect={runner.disconnectTreadmill}
            />
            <DeviceCard
              icon={<WatchIcon size={24} className="text-pink" />}
              name={s.watchConnected ? "Garmin watch" : "Garmin watch (optional)"}
              detail={
                s.watchConnected
                  ? [
                      s.watch.heartRate ? `HR ${s.watch.heartRate} bpm` : "Linked",
                      s.watch.battery !== undefined && `${s.watch.battery}% battery`,
                    ]
                      .filter(Boolean)
                      .join(" · ")
                  : 'Start "Virtual Run" first'
              }
              linked={s.watchConnected}
              onConnect={runner.toggleWatch}
              onDisconnect={runner.toggleWatch}
            />
          </div>

          {/* route */}
          <div className="flex flex-col gap-3.5 rounded-3xl bg-panel p-5.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 items-start gap-2">
                {route && (
                  <CollapseButton open={routeOpen} onToggle={toggleRoute} label="route details" id="route-body" />
                )}
                <div className="min-w-0">
                  <p className="text-[17px] font-bold">{route ? route.name : "No route yet"}</p>
                  <p className="mt-0.5 text-sm text-mist">
                    {route
                      ? [
                          route.fileName,
                          `+${Math.round(route.ascent)} m / −${Math.round(route.descent)} m`,
                          route.waypoints.length > 0 &&
                            `${route.waypoints.length} aid station${route.waypoints.length === 1 ? "" : "s"}`,
                        ]
                          .filter(Boolean)
                          .join(" · ")
                      : "A GPX file with elevation, or build a loop on the map. Waypoints on the track show up as aid stations."}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <BossTowersButton runner={runner} s={s} className={`${btn.outline} h-11 px-4.5 text-sm`} />
                <RoutePacksButton runner={runner} s={s} className={`${btn.outline} h-11 px-4.5 text-sm`} />
                <RouteLibraryButton
                  runner={runner}
                  loadedId={route ? s.libraryId : null}
                  className={`${btn.outline} h-11 px-4.5 text-sm`}
                />
                <Link to="/builder" className={`${btn.outline} h-11 px-4.5 text-sm`}>
                  <RouteIcon size={16} />
                  Build a loop
                </Link>
                <FileButton
                  accept={GPX_ACCEPT}
                  onFile={runner.loadGpx}
                  className={`${route ? btn.outline : btn.primary} h-11 px-4.5 text-sm`}
                >
                  {route ? "Replace GPX" : "Load GPX"}
                </FileButton>
              </div>
            </div>
            {s.routeError && <Warning>{s.routeError}</Warning>}
            {s.bossLoading && (
              <p role="status" className="rounded-[14px] bg-raised px-3.5 py-3 text-sm text-haze">
                Fetching the climb's road and elevation…
              </p>
            )}
            {s.bossError && <Warning>{s.bossError}</Warning>}
            {s.packLoading && (
              <p role="status" className="rounded-[14px] bg-raised px-3.5 py-3 text-sm text-haze">
                Loading the route…
              </p>
            )}
            {route && routeOpen && (
              <div id="route-body" className="flex flex-col gap-3.5">
                {!s.boss && <MiniProfile s={s} />}
                <VideoSetting route={route} />
              </div>
            )}
          </div>

          {route && s.boss && <BossIntroCard s={s} runner={runner} />}

          <InclineSettings s={s} onChange={runner.updateSettings} />

          <div className="mt-auto flex flex-wrap gap-3">
            {route && s.boss?.record.checkpoint && (
              <button
                type="button"
                disabled={!canStart}
                onClick={() => runner.startBossRun(true)}
                className={`${btn.outline} h-16 flex-[1_1_220px] text-lg`}
              >
                <PlayIcon size={16} />
                From {s.boss.record.checkpoint.name} ({clock(s.boss.record.checkpoint.s)})
              </button>
            )}
            {route && s.savedSpot !== null && s.savedSpot >= 100 && (
              <button
                type="button"
                disabled={!canStart}
                onClick={() => runner.startRun(s.savedSpot!)}
                className={`${btn.outline} h-16 flex-[1_1_220px] text-lg`}
              >
                <PlayIcon size={16} />
                Resume from {km(s.savedSpot, 1)} km
              </button>
            )}
            <button
              type="button"
              disabled={!canStart}
              onClick={() => (s.boss ? runner.startBossRun(false) : runner.startRun(0))}
              className={`${btn.primary} h-16 flex-[1_1_220px] text-lg`}
            >
              {s.boss ? (s.boss.record.attempts.length ? "Rematch" : "Fight the boss") : "Start route"}
              <ArrowRightIcon size={20} />
            </button>
          </div>
          {s.sim && (
            <p className="-mt-2 flex flex-wrap items-center justify-center gap-x-2 text-center text-sm text-mist">
              <span className="rounded-full bg-flame px-2.5 py-0.5 text-xs font-bold text-night">DEBUG</span>
              Runs are simulated and not saved.
              <button
                type="button"
                onClick={() => runner.setDebug(false)}
                className="cursor-pointer text-peri underline hover:text-white"
              >
                Turn off
              </button>
            </p>
          )}
          {!canStart && (
            <p className="-mt-2 text-center text-sm text-mist">
              {route ? "Link the treadmill or your watch to start." : "Load a route to start."}
            </p>
          )}
          <LogPanel text={s.log} />
        </section>
      </div>
    </div>
  );
}

const hoursRange = ([a, b]: [number, number]) => {
  const lo = Math.max(1, Math.round(a));
  const hi = Math.max(lo, Math.round(b));
  if (b < 1.5) return `${Math.round(a * 60)}–${Math.round(b * 60)} min`;
  return lo === hi ? `${lo} h` : `${lo}–${hi} h`;
};

function DeviceCard(p: {
  icon: ReactNode;
  name: string;
  detail: string;
  linked: boolean;
  onConnect: () => void;
  onDisconnect: () => void;
}) {
  return (
    <div className="flex min-w-0 flex-[1_1_240px] items-center gap-3.5 rounded-3xl bg-panel p-5">
      <span className="flex size-12 flex-none items-center justify-center rounded-2xl bg-raised">{p.icon}</span>
      <div className="min-w-0 flex-1">
        <p className="text-[17px] font-bold">{p.name}</p>
        <p className="mt-0.5 text-sm text-mist">{p.detail}</p>
      </div>
      {p.linked ? (
        <button
          type="button"
          onClick={p.onDisconnect}
          title={`Disconnect ${p.name.toLowerCase()}`}
          className="group inline-flex h-11 cursor-pointer items-center gap-1.5 rounded-full px-2 text-[13px] font-bold text-lime"
        >
          <span className="size-[9px] rounded-full bg-lime group-hover:bg-flame" />
          <span className="group-hover:hidden">Linked</span>
          <span className="hidden text-flame group-hover:inline">Unlink</span>
        </button>
      ) : (
        <button type="button" onClick={p.onConnect} className={`${btn.primary} h-11 px-4.5 text-sm`}>
          Connect
        </button>
      )}
    </div>
  );
}

function Warning({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-center gap-2.5 rounded-[14px] bg-warn-bg px-3.5 py-3 text-sm text-warn">
      <WarningIcon size={18} className="flex-none text-flame" />
      <span>{children}</span>
    </p>
  );
}

function MiniProfile({ s }: { s: Snapshot }) {
  const route = s.route!;
  const top = summit(route);
  const st = s.settings;
  const scale = scaleFactor(st);
  const maxI = Math.min(Number(st.maxInc), s.incRange.max);
  const minI = Math.max(Number(st.minInc), s.incRange.min);
  const warnings = capWarnings(route, scale, minI, maxI);
  return (
    <>
      <ProfileChart
        route={route}
        look="flat"
        fill="var(--color-track)"
        padTop={40}
        padBottom={10}
        label={`Route elevation profile, highest point ${Math.round(top.ele)} m`}
        className="h-[110px] overflow-hidden rounded-2xl bg-raised"
      >
        {(geo) => (
          <>
            <span
              className="absolute -translate-x-1/2 -translate-y-[120%] text-xs font-semibold whitespace-nowrap"
              style={{
                left: `${clampPct(geo.left(top.d))}%`,
                top: `${geo.top(top.ele)}%`,
              }}
            >
              ▲ {Math.round(top.ele)} m
            </span>
            {route.waypoints.map((w) => (
              <span
                key={`${w.name}-${w.d}`}
                className="absolute bottom-0 h-3 w-0.5 bg-haze"
                style={{ left: `${geo.left(w.d)}%` }}
                title={`${w.name} · ${km(w.d, 1)} km`}
              />
            ))}
          </>
        )}
      </ProfileChart>
      <KmAxis totalM={route.total} className="-mt-1.5" />
      {warnings.map((w) => (
        <Warning key={w.kind}>
          {w.kind === "max"
            ? `Steepest part is ${w.routeGrade.toFixed(1)}%. It will be capped at your max of ${w.limit}% for ${km(w.lengthM, 1)} km in total.`
            : `Steepest descent is ${signed(w.routeGrade, 1)}%. It will be held at your min of ${signed(w.limit, 1)}% for ${km(w.lengthM, 1)} km in total.`}
        </Warning>
      ))}
    </>
  );
}

/** The YouTube link for the run screen's Video view, kept per route. */
function VideoSetting({ route }: { route: GpxRoute }) {
  const key = routeKey(route);
  const [text, setText] = useState(() => loadVideo(key));
  useEffect(() => setText(loadVideo(key)), [key]);
  const bad = text.trim() !== "" && !parseYouTubeId(text);
  const save = () => {
    const url = text.trim();
    if (bad || url === loadVideo(key)) return;
    storeVideo(key, url);
    // a new video means you want to see it: open the run screen on it
    if (url) storeStage({ ...loadStage(), view: "video" });
  };
  return (
    <label className="flex flex-col gap-1.5 text-[13px] font-medium text-mist">
      <span className="flex items-center gap-1.5">
        <VideoIcon size={15} /> YouTube video (optional)
      </span>
      <input
        type="url"
        inputMode="url"
        autoComplete="off"
        placeholder="Paste a YouTube link to run with it"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => e.key === "Enter" && save()}
        aria-invalid={bad}
        aria-describedby="help-video"
        className="h-12 rounded-[14px] bg-raised px-3.5 text-[15px] text-white outline-none placeholder:text-mist focus:outline-3 focus:outline-lime"
      />
      <span id="help-video" className={`text-xs leading-snug font-normal ${bad ? "text-warn" : "text-mist"}`}>
        {bad
          ? "That isn't a YouTube link."
          : "Plays full-screen behind your numbers in the run screen's Video view, and pauses when you pause."}
      </span>
    </label>
  );
}

/** keep a centred label inside its box */
export const clampPct = (p: number) => Math.min(Math.max(p, 6), 94);

type NumericKey = Exclude<keyof Settings, "source" | "hrZones">;

const INCLINE_FIELDS: {
  key: NumericKey;
  label: string;
  unit: string;
  min: number;
  max: number;
  step: number;
  help: (s: Snapshot) => string;
}[] = [
  {
    key: "minInc",
    label: "Min incline",
    unit: "%",
    min: -3,
    max: 10,
    step: 0.5,
    help: (s) =>
      `The lowest it goes on descents; steeper downhills are held here. Your treadmill goes down to ${signed(s.incRange.min, 0)}%.`,
  },
  {
    key: "maxInc",
    label: "Max incline",
    unit: "%",
    min: 0,
    max: 40,
    step: 0.5,
    help: (s) =>
      `The treadmill never goes steeper than this; steeper parts are capped. Your treadmill goes up to ${s.incRange.max}%.`,
  },
];

const Help = ({ id, children }: { id: string; children: ReactNode }) => (
  <p id={id} className="text-xs leading-snug font-normal text-mist">
    {children}
  </p>
);

const SOURCES: { value: SourceSetting; label: string }[] = [
  { value: "auto", label: "Auto" },
  { value: "treadmill", label: "Treadmill" },
  { value: "watch", label: "Watch" },
];

function InclineSettings({ s, onChange }: { s: Snapshot; onChange: (p: Partial<Settings>) => void }) {
  const st = s.settings;
  const [open, toggle] = useOpen("incline", false);
  const summary = [
    SOURCES.find((o) => o.value === st.source)?.label ?? "Auto",
    `${signed(Number(st.minInc), 1).replace(/\.0$/, "")} to ${Number(st.maxInc)}%`,
    st.hrZones ? "HR zones set" : "no HR zones",
  ].join(" · ");
  return (
    <div className="flex flex-col gap-4 rounded-3xl bg-panel p-5.5">
      <div className="flex min-w-0 items-start gap-2">
        <CollapseButton open={open} onToggle={toggle} label="incline settings" id="incline-body" />
        <button type="button" onClick={toggle} className="min-w-0 cursor-pointer text-left" tabIndex={-1}>
          <p className="text-[17px] font-bold">Incline settings</p>
          {!open && <p className="mt-0.5 text-sm text-mist">{summary}</p>}
        </button>
      </div>
      {open && (
        <div id="incline-body" className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
            <span id="source-label" className="text-sm font-bold">
              Position from
            </span>
            <div
              role="group"
              aria-labelledby="source-label"
              aria-describedby="help-source"
              className="inline-flex rounded-full bg-raised p-1"
            >
              {SOURCES.map((o) => (
                <button
                  key={o.value}
                  type="button"
                  aria-pressed={st.source === o.value}
                  onClick={() => onChange({ source: o.value })}
                  className={`h-10 cursor-pointer rounded-full px-4.5 text-sm font-bold ${
                    st.source === o.value ? "bg-lime text-night" : "text-white hover:bg-panel"
                  }`}
                >
                  {o.label}
                </button>
              ))}
            </div>
            <span className="text-sm text-mist">{st.source === "auto" ? `Using ${s.activeSource}` : ""}</span>
            <p id="help-source" className="basis-full text-xs leading-snug text-mist">
              Which device says how far along the route you are. Auto uses the watch when it's linked, otherwise the
              treadmill.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2">
            {INCLINE_FIELDS.map(({ key, label, unit, help, ...range }) => (
              <label key={key} className="flex flex-col gap-1.5 text-[13px] font-medium text-mist">
                {label}
                <span className="flex h-13 items-center gap-1.5 rounded-[14px] bg-raised px-3.5 text-white focus-within:outline-3 focus-within:outline-lime">
                  <input
                    type="number"
                    inputMode="decimal"
                    value={st[key]}
                    {...range}
                    onChange={(e) => onChange({ [key]: e.target.value })}
                    aria-describedby={`help-${key}`}
                    className="w-full min-w-0 border-0 bg-transparent text-[22px] font-extrabold text-white outline-none"
                  />
                  {unit}
                </span>
                <Help id={`help-${key}`}>{help(s)}</Help>
              </label>
            ))}
          </div>
          <div className="flex flex-col gap-1.5 text-sm text-mist">
            <ZonesSetting zones={st.hrZones} onChange={(z) => onChange({ hrZones: z })} />
            <Help id="help-zones">With zones, the run screen shows which zone you're in.</Help>
          </div>
        </div>
      )}
    </div>
  );
}

/** A setup box's open state, remembered between visits. Starts at the default so the
 * server render and the first client render agree, then picks up what was stored. */
function useOpen(name: string, initial: boolean): [boolean, () => void] {
  const [open, setOpen] = useState(initial);
  useEffect(() => {
    const stored = loadOpen()[name];
    if (stored !== undefined) setOpen(stored);
  }, [name]);
  const toggle = () =>
    setOpen((o) => {
      storeOpen(name, !o);
      return !o;
    });
  return [open, toggle];
}

function CollapseButton(p: { open: boolean; onToggle: () => void; label: string; id: string }) {
  return (
    <button
      type="button"
      onClick={p.onToggle}
      aria-expanded={p.open}
      aria-controls={p.id}
      aria-label={`${p.open ? "Hide" : "Show"} ${p.label}`}
      title={`${p.open ? "Hide" : "Show"} ${p.label}`}
      className="-ml-1.5 flex size-7 flex-none cursor-pointer items-center justify-center rounded-full text-mist hover:bg-raised hover:text-white"
    >
      <ChevronDownIcon size={18} className={`transition-transform ${p.open ? "" : "-rotate-90"}`} />
    </button>
  );
}
