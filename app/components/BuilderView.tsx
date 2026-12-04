import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { km } from "~/lib/format";
import { buildLoop, downloadGpx, searchPlace, type BuiltRoute, type Surface } from "~/lib/route-builder";
import { summit } from "~/lib/route-analysis";
import { hasRoute, saveRoute } from "~/lib/library";
import { loadBuilder, storeBuilder, storeRoute } from "~/lib/storage";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckIcon,
  DownloadIcon,
  LibraryIcon,
  LocateIcon,
  Logo,
  RouteIcon,
  ShuffleIcon,
  WarningIcon,
} from "./icons";
import { KmAxis, ProfileChart } from "./ProfileChart";
import { RouteMap, type MapView } from "./RouteMap";
import { btn, Chip, Strong } from "./ui";

const PRESETS = ["5", "10", "15", "21.1"];
const SURFACES: { value: Surface; label: string; help: string }[] = [
  { value: "trails", label: "Trails", help: "Prefers footpaths, tracks and trails." },
  { value: "roads", label: "Roads", help: "Prefers pavements, streets and paved paths." },
];
/** zoomed out over Europe until you pick a spot */
const DEFAULT_VIEW: MapView = { lat: 50.5, lon: 8, zoom: 4 };

export function BuilderView() {
  const navigate = useNavigate();
  const [view, setView] = useState<MapView>(DEFAULT_VIEW);
  const [start, setStart] = useState<{ lat: number; lon: number } | null>(null);
  const [place, setPlace] = useState<string | undefined>();
  const [distanceKm, setDistanceKm] = useState("10");
  const [surface, setSurface] = useState<Surface>("trails");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState<"route" | "search" | "locate" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<BuiltRoute | null>(null);
  const [seed, setSeed] = useState(0);
  const [loaded, setLoaded] = useState(false);

  // restore the last start point and choices (client only)
  useEffect(() => {
    const b = loadBuilder();
    if (b) {
      setView({ lat: b.lat, lon: b.lon, zoom: b.zoom });
      setStart({ lat: b.lat, lon: b.lon });
      setPlace(b.place);
      setDistanceKm(b.distanceKm);
      setSurface(b.surface);
    }
    setLoaded(true);
  }, []);

  const distanceM = Number(distanceKm) * 1000;
  const distanceOk = distanceM >= 1000 && distanceM <= 100_000;

  const pick = (lat: number, lon: number, name?: string) => {
    setStart({ lat, lon });
    setPlace(name);
    setResult(null);
    setError(null);
  };

  const make = async (nextSeed = seed) => {
    if (!start || !distanceOk) return;
    setBusy("route");
    setError(null);
    try {
      const r = await buildLoop({ ...start, distanceM, surface, seed: nextSeed, place });
      setResult(r);
      setSeed(nextSeed);
      storeBuilder({ ...start, zoom: view.zoom, place, distanceKm, surface });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
    setBusy(null);
  };

  const search = async (e: FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;
    setBusy("search");
    setError(null);
    try {
      const p = await searchPlace(q);
      if (!p) setError(`Couldn't find "${q}".`);
      else {
        setView({ lat: p.lat, lon: p.lon, zoom: 14 });
        pick(p.lat, p.lon, p.name);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
    setBusy(null);
  };

  const locate = () => {
    if (!navigator.geolocation) return setError("This browser can't share your location.");
    setBusy("locate");
    setError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude: lat, longitude: lon } = pos.coords;
        setView({ lat, lon, zoom: 14 });
        pick(lat, lon);
        setBusy(null);
      },
      () => {
        setError("Couldn't get your location. Click the map instead.");
        setBusy(null);
      },
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  };

  const runIt = () => {
    if (!result) return;
    // a built loop only goes into the route library when you press Save
    storeRoute({ fileName: result.fileName, text: result.gpx, source: "builder", saved: true });
    navigate("/");
  };

  return (
    <div className="flex min-h-screen flex-col px-[clamp(16px,3vw,40px)] py-6.5">
      <div className="mx-auto flex w-full max-w-[1360px] flex-1 flex-col gap-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <Link to="/" className="flex items-center gap-3">
            <Logo size={34} />
            <span className="text-[22px] font-extrabold">Trailrunner</span>
          </Link>
          <Link to="/" className={`${btn.outline} h-11 px-4.5 text-sm`}>
            <ArrowLeftIcon size={16} />
            Back to setup
          </Link>
        </header>

        <div className="flex flex-1 flex-wrap items-stretch gap-6">
          {/* controls */}
          <section className="flex min-w-0 flex-[1_1_380px] flex-col gap-4 lg:max-w-[460px]">
            <div>
              <h1 className="text-[clamp(36px,4vw,48px)] leading-none font-extrabold tracking-[-0.03em]">
                Build a <span className="text-lime">loop.</span>
              </h1>
              <p className="mt-3 text-[17px] leading-[1.45] text-haze">
                Pick a start on the map and a distance. You get a loop on real paths, with the hills the treadmill will
                follow.
              </p>
            </div>

            <div className="flex flex-col gap-3.5 rounded-3xl bg-panel p-5.5">
              <p className="text-[17px] font-bold">Start</p>
              <form onSubmit={search} className="flex gap-2">
                <label className="sr-only" htmlFor="place-search">
                  Search for a place
                </label>
                <input
                  id="place-search"
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search a town or address"
                  className="h-11 min-w-0 flex-1 rounded-[14px] border-0 bg-raised px-3.5 text-[15px] text-white placeholder:text-mist"
                />
                <button
                  type="submit"
                  disabled={busy === "search"}
                  className={`${btn.secondary} h-11 bg-raised px-4 text-sm`}
                >
                  {busy === "search" ? "…" : "Find"}
                </button>
                <button
                  type="button"
                  onClick={locate}
                  disabled={busy === "locate"}
                  title="Use my location"
                  aria-label="Use my location"
                  className={`${btn.secondary} size-11 flex-none bg-raised`}
                >
                  <LocateIcon size={18} />
                </button>
              </form>
              <p className="text-sm text-mist" aria-live="polite">
                {start ? (
                  <>
                    <span className="mr-1.5 inline-block size-2.5 rounded-full bg-lime align-middle" />
                    {place ? <Strong>{place}</Strong> : "Start set"} · {start.lat.toFixed(4)}, {start.lon.toFixed(4)}
                  </>
                ) : (
                  "Click the map to set where the loop starts and ends."
                )}
              </p>
            </div>

            <div className="flex flex-col gap-4 rounded-3xl bg-panel p-5.5">
              <label className="flex flex-col gap-1.5 text-[13px] font-medium text-mist">
                Distance
                <span className="flex h-13 items-center gap-1.5 rounded-[14px] bg-raised px-3.5 text-white focus-within:outline-3 focus-within:outline-lime">
                  <input
                    type="number"
                    inputMode="decimal"
                    min={1}
                    max={100}
                    step={0.5}
                    value={distanceKm}
                    onChange={(e) => {
                      setDistanceKm(e.target.value);
                      setResult(null);
                    }}
                    className="w-full min-w-0 border-0 bg-transparent text-[22px] font-extrabold text-white outline-none"
                  />
                  km
                </span>
              </label>
              <div className="-mt-1 flex flex-wrap gap-2" role="group" aria-label="Quick distances">
                {PRESETS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    aria-pressed={distanceKm === p}
                    onClick={() => {
                      setDistanceKm(p);
                      setResult(null);
                    }}
                    className={`h-9 cursor-pointer rounded-full px-3.5 text-sm font-bold ${
                      distanceKm === p ? "bg-lime text-night" : "bg-raised text-white hover:bg-track"
                    }`}
                  >
                    {p === "21.1" ? "Half" : `${p} km`}
                  </button>
                ))}
              </div>
              {!distanceOk && distanceKm !== "" && (
                <p className="-mt-2 text-xs text-warn">Pick a distance from 1 to 100 km.</p>
              )}

              <div className="flex flex-col gap-1.5">
                <span id="surface-label" className="text-[13px] font-medium text-mist">
                  Prefer
                </span>
                <div
                  role="group"
                  aria-labelledby="surface-label"
                  className="inline-flex self-start rounded-full bg-raised p-1"
                >
                  {SURFACES.map((o) => (
                    <button
                      key={o.value}
                      type="button"
                      aria-pressed={surface === o.value}
                      onClick={() => {
                        setSurface(o.value);
                        setResult(null);
                      }}
                      className={`h-10 cursor-pointer rounded-full px-4.5 text-sm font-bold ${
                        surface === o.value ? "bg-lime text-night" : "text-white hover:bg-panel"
                      }`}
                    >
                      {o.label}
                    </button>
                  ))}
                </div>
                <p className="text-xs leading-snug text-mist">{SURFACES.find((o) => o.value === surface)!.help}</p>
              </div>

              <button
                type="button"
                disabled={!start || !distanceOk || busy === "route" || !loaded}
                onClick={() => make(seed)}
                className={`${result ? btn.outline : btn.primary} h-14 text-[17px]`}
              >
                <RouteIcon size={20} />
                {busy === "route" ? "Finding a loop…" : result ? "Make it again" : "Make route"}
              </button>
            </div>

            {error && (
              <p
                role="alert"
                className="flex items-center gap-2.5 rounded-[14px] bg-warn-bg px-3.5 py-3 text-sm text-warn"
              >
                <WarningIcon size={18} className="flex-none text-flame" />
                <span>{error}</span>
              </p>
            )}
          </section>

          {/* map + result */}
          <section className="flex min-w-0 flex-[2_1_520px] flex-col gap-4 max-lg:order-first">
            <div className="relative min-h-[min(420px,55vh)] flex-1 overflow-hidden rounded-[32px] bg-deep">
              {loaded && (
                <RouteMap
                  view={view}
                  start={start}
                  points={result?.points ?? null}
                  onPick={(lat, lon) => pick(lat, lon)}
                  onMove={setView}
                  className="absolute inset-0"
                />
              )}
              {busy === "route" && (
                <div className="pointer-events-none absolute inset-x-0 top-4 z-[1000] flex justify-center">
                  <span className="rounded-full bg-night/90 px-4 py-2 text-sm font-semibold text-lime">
                    Finding a {distanceKm} km loop…
                  </span>
                </div>
              )}
            </div>
            {result && <ResultCard r={result} busy={busy === "route"} onAnother={() => make(seed + 1)} onRun={runIt} />}
          </section>
        </div>
      </div>
    </div>
  );
}

function ResultCard({
  r,
  busy,
  onAnother,
  onRun,
}: {
  r: BuiltRoute;
  busy: boolean;
  onAnother: () => void;
  onRun: () => void;
}) {
  const route = r.route;
  const top = summit(route);
  const offPct = Math.round(((route.total - r.askedM) / r.askedM) * 100);
  return (
    <div className="flex flex-col gap-3.5 rounded-3xl bg-panel p-5.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[17px] font-bold">{r.name}</p>
          <p className="mt-0.5 text-sm text-mist">
            {Math.abs(offPct) >= 3
              ? `${offPct > 0 ? "+" : "−"}${Math.abs(offPct)}% from the ${km(r.askedM, 1)} km you asked for`
              : "Right on the distance you asked for"}
          </p>
        </div>
        <button
          type="button"
          onClick={onAnother}
          disabled={busy}
          className={`${btn.secondary} h-11 bg-raised px-4.5 text-sm`}
        >
          <ShuffleIcon size={16} />
          Another loop
        </button>
      </div>
      <div className="flex flex-wrap gap-2.5">
        <Chip>
          <Strong>{km(route.total)}</Strong> km
        </Chip>
        <Chip>
          <Strong>+{Math.round(route.ascent)}</Strong> m up
        </Chip>
        <Chip>
          max <Strong>{route.maxGrade.toFixed(1)}</Strong>% grade
        </Chip>
      </div>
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
          <span
            className="absolute -translate-x-1/2 -translate-y-[120%] text-xs font-semibold whitespace-nowrap"
            style={{ left: `${Math.min(Math.max(geo.left(top.d), 6), 94)}%`, top: `${geo.top(top.ele)}%` }}
          >
            ▲ {Math.round(top.ele)} m
          </span>
        )}
      </ProfileChart>
      <KmAxis totalM={route.total} className="-mt-1.5" />
      <div className="flex flex-wrap gap-3">
        <Action onClick={() => downloadGpx(r)} className={`${btn.outline} h-14 flex-[1_1_200px] text-[17px]`}>
          <DownloadIcon size={18} />
          Download GPX
        </Action>
        <SaveButton r={r} />
        <Action onClick={onRun} className={`${btn.primary} h-14 flex-[1_1_200px] text-[17px]`}>
          Run this route
          <ArrowRightIcon size={20} />
        </Action>
      </div>
    </div>
  );
}

const Action = ({ onClick, className, children }: { onClick: () => void; className: string; children: ReactNode }) => (
  <button type="button" onClick={onClick} className={className}>
    {children}
  </button>
);

/** Adds the built loop to the route library; shows when it's already there. */
function SaveButton({ r }: { r: BuiltRoute }) {
  const [state, setState] = useState<"unsaved" | "saving" | "saved" | "error">("unsaved");
  useEffect(() => {
    let live = true;
    setState("unsaved");
    hasRoute(r.gpx).then(
      (has) => live && has && setState("saved"),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [r]);
  const save = () => {
    setState("saving");
    saveRoute(r.gpx, r.route, "builder").then(
      () => setState("saved"),
      () => setState("error"),
    );
  };
  return (
    <button
      type="button"
      onClick={save}
      disabled={state === "saving" || state === "saved"}
      className={
        state === "saved"
          ? "inline-flex h-14 flex-[1_1_200px] items-center justify-center gap-2 rounded-full border-2 border-lime text-[17px] font-bold text-lime"
          : `${btn.outline} h-14 flex-[1_1_200px] text-[17px]`
      }
    >
      {state === "saved" ? <CheckIcon size={18} /> : <LibraryIcon size={18} />}
      {state === "saved" ? "Saved to library" : state === "error" ? "Couldn't save. Try again" : "Save to library"}
    </button>
  );
}
