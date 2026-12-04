import { useEffect, useRef, useState, type ReactNode } from "react";
import { hms, km } from "~/lib/format";
import {
  deleteRoute,
  exportLibrary,
  importLibrary,
  listRoutes,
  onLibraryChange,
  routeStats,
  setStarred,
  type LibraryRoute,
} from "~/lib/library";
import type { TrailRunner } from "~/lib/trail-runner";
import { DownloadIcon, PencilIcon, StarIcon, TrashIcon, UploadIcon } from "./icons";
import { btn, FileButton } from "./ui";

/** rows shown before "Show all" */
const FIRST_ROWS = 5;

/** The library's routes, kept fresh as they're added, renamed or run. Null while loading. */
function useLibrary() {
  const [routes, setRoutes] = useState<LibraryRoute[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    const load = () =>
      listRoutes().then(
        (r) => live && (setRoutes(r), setError(null)),
        (err) => live && (setRoutes([]), setError(err instanceof Error ? err.message : String(err))),
      );
    void load();
    const off = onLibraryChange(() => void load());
    return () => {
      live = false;
      off();
    };
  }, []);
  return { routes, error };
}

export function RouteLibrary({ runner, loadedId }: { runner: TrailRunner; loadedId: string | null }) {
  const { routes, error } = useLibrary();
  const [showAll, setShowAll] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const doExport = async () => {
    try {
      const blob = await exportLibrary();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `trailrunner-routes-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      setNote(null);
    } catch (err) {
      setNote("Export failed: " + (err instanceof Error ? err.message : String(err)));
    }
  };

  const doImport = async (file: File) => {
    try {
      const { added, merged } = await importLibrary(await file.text());
      setNote(
        [
          `${added} new route${added === 1 ? "" : "s"} added`,
          merged > 0 && `${merged} already here (runs and stars merged)`,
        ]
          .filter(Boolean)
          .join(", ") + ".",
      );
    } catch (err) {
      setNote(err instanceof Error ? err.message : String(err));
    }
  };

  const list = routes ?? [];
  const shown = showAll ? list : list.slice(0, FIRST_ROWS);

  return (
    <div className="flex flex-col gap-3.5 rounded-3xl bg-panel p-5.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[17px] font-bold">
          Route library
          {list.length > 0 && <span className="ml-2 text-sm font-semibold text-mist">{list.length}</span>}
        </p>
        <div className="flex gap-1">
          <button
            type="button"
            onClick={doExport}
            disabled={list.length === 0}
            className={`${btn.secondary} h-9 px-3 text-[13px] text-haze`}
            title="Save every route and its stats to a file"
          >
            <DownloadIcon size={14} />
            Export
          </button>
          <FileButton
            accept=".json,application/json"
            onFile={doImport}
            className={`${btn.secondary} h-9 px-3 text-[13px] text-haze`}
          >
            <UploadIcon size={14} />
            Import
          </FileButton>
        </div>
      </div>

      {note && (
        <p role="status" className="rounded-2xl bg-raised px-4 py-3 text-sm text-haze">
          {note}
        </p>
      )}
      {error && <p className="text-sm text-warn">{error}</p>}

      {routes && list.length === 0 && !error && (
        <p className="text-sm text-mist">
          Every GPX you load or loop you build is saved here, with your times on it. Tap one to run it again.
        </p>
      )}

      {shown.length > 0 && (
        <ul className="flex flex-col gap-2">
          {shown.map((r) => (
            <RouteRow key={r.id} r={r} loaded={r.id === loadedId} runner={runner} />
          ))}
        </ul>
      )}

      {list.length > FIRST_ROWS && (
        <button
          type="button"
          onClick={() => setShowAll(!showAll)}
          className="cursor-pointer self-start text-sm font-bold text-lime hover:text-lime-hi"
        >
          {showAll ? "Show fewer" : `Show all ${list.length} routes`}
        </button>
      )}
    </div>
  );
}

function RouteRow({ r, loaded, runner }: { r: LibraryRoute; loaded: boolean; runner: TrailRunner }) {
  const [mode, setMode] = useState<"view" | "rename" | "delete">("view");
  const stats = routeStats(r);

  if (mode === "rename") return <RenameRow r={r} runner={runner} onDone={() => setMode("view")} />;

  if (mode === "delete")
    return (
      <li className="flex flex-wrap items-center gap-3 rounded-2xl bg-warn-bg px-4 py-3">
        <p className="min-w-0 flex-1 text-sm text-warn">
          Delete <strong className="font-bold">{r.name}</strong>
          {stats.runs > 0 && ` and its ${stats.runs} run${stats.runs === 1 ? "" : "s"}`}?
        </p>
        <div className="flex gap-2">
          <button type="button" onClick={() => setMode("view")} className={`${btn.outline} h-9 px-4 text-[13px]`}>
            Keep
          </button>
          <button
            type="button"
            onClick={() => void deleteRoute(r.id)}
            className="inline-flex h-9 cursor-pointer items-center rounded-full bg-flame px-4 text-[13px] font-bold text-night hover:bg-sunrise"
          >
            Delete
          </button>
        </div>
      </li>
    );

  return (
    <li
      className={`flex items-center rounded-2xl bg-raised pr-1 transition-colors hover:bg-[#2b3274] sm:gap-1 sm:pr-1.5 ${loaded ? "outline-2 outline-lime" : ""}`}
    >
      <button
        type="button"
        onClick={() => void runner.loadFromLibrary(r)}
        aria-current={loaded || undefined}
        title={loaded ? "Loaded" : `Load ${r.name}`}
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-2xl p-2.5 pr-1 text-left sm:gap-3.5"
      >
        <Sparkline profile={r.profile} className="h-10 w-14 flex-none sm:w-24" />
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="text-[15px] leading-snug font-bold [overflow-wrap:anywhere]">{r.name}</span>
            {loaded && (
              <span className="flex-none rounded-full bg-lime px-2 py-0.5 text-[11px] font-bold text-night">
                Loaded
              </span>
            )}
          </span>
          <span className="block text-[13px] text-haze">
            {km(r.distanceM, 1)} km · +{Math.round(r.ascentM)} m{r.source === "builder" && " · built loop"}
          </span>
          <span className="block text-[13px] text-mist">{statsLine(stats)}</span>
        </span>
      </button>
      <IconButton
        label={r.starred ? `Unstar ${r.name}` : `Star ${r.name}`}
        pressed={r.starred}
        onClick={() => void setStarred(r.id, !r.starred)}
        className={r.starred ? "text-moon" : "text-mist"}
      >
        <StarIcon size={18} filled={r.starred} />
      </IconButton>
      <IconButton label={`Rename ${r.name}`} onClick={() => setMode("rename")} className="text-mist">
        <PencilIcon size={17} />
      </IconButton>
      <IconButton label={`Delete ${r.name}`} onClick={() => setMode("delete")} className="text-mist hover:text-flame">
        <TrashIcon size={17} />
      </IconButton>
    </li>
  );
}

function RenameRow({ r, runner, onDone }: { r: LibraryRoute; runner: TrailRunner; onDone: () => void }) {
  const [name, setName] = useState(r.name);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.select(), []);
  const save = () => {
    if (name.trim() && name.trim() !== r.name) void runner.renameLibraryRoute(r.id, name);
    onDone();
  };
  return (
    <li className="flex items-center gap-2 rounded-2xl bg-raised p-2.5">
      <form
        className="flex min-w-0 flex-1 flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <input
          ref={input}
          value={name}
          aria-label="Route name"
          maxLength={80}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && onDone()}
          className="h-10 min-w-0 flex-[1_1_180px] rounded-xl border-0 bg-panel px-3 text-[15px] font-bold text-white"
        />
        <div className="flex gap-2">
          <button type="button" onClick={onDone} className={`${btn.outline} h-9 px-4 text-[13px]`}>
            Cancel
          </button>
          <button type="submit" className={`${btn.primary} h-9 px-4 text-[13px]`}>
            Save
          </button>
        </div>
      </form>
    </li>
  );
}

function IconButton(p: {
  label: string;
  onClick: () => void;
  className: string;
  pressed?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={p.onClick}
      aria-label={p.label}
      aria-pressed={p.pressed}
      title={p.label}
      className={`flex size-8 flex-none cursor-pointer items-center justify-center rounded-full hover:bg-panel sm:size-9 ${p.className}`}
    >
      {p.children}
    </button>
  );
}

/** A small filled elevation profile. */
function Sparkline({ profile, className }: { profile: number[]; className: string }) {
  if (profile.length < 2) return <span className={`rounded-lg bg-panel ${className}`} />;
  const lo = Math.min(...profile);
  const hi = Math.max(...profile);
  const span = Math.max(hi - lo, 30); // flat routes stay flat-looking
  const W = 100;
  const H = 40;
  const x = (i: number) => ((i / (profile.length - 1)) * W).toFixed(1);
  const y = (e: number) => (H - 4 - ((e - lo) / span) * (H - 10)).toFixed(1);
  const pts = profile.map((e, i) => `${x(i)},${y(e)}`);
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="none"
      aria-hidden="true"
      className={`rounded-lg bg-panel ${className}`}
    >
      <polygon points={`0,${H} ${pts.join(" ")} ${W},${H}`} fill="var(--color-track)" />
      <polyline
        points={pts.join(" ")}
        fill="none"
        stroke="var(--color-lime)"
        strokeWidth="1.6"
        vectorEffect="non-scaling-stroke"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function statsLine(s: ReturnType<typeof routeStats>): string {
  if (!s.runs || !s.last) return "Not run yet";
  const parts = [`${s.runs} run${s.runs === 1 ? "" : "s"}`];
  if (s.bestS !== null) parts.push(`best ${hms(s.bestS)}`);
  const last = s.last;
  parts.push(`last ${dayLabel(last.at)}${last.finished ? "" : ` (${km(last.endM - last.startM, 1)} km)`}`);
  return parts.join(" · ");
}

function dayLabel(at: number): string {
  const d = new Date(at);
  const today = new Date();
  const days = Math.round(
    (new Date(today.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86_400_000,
  );
  if (days === 0) return "today";
  if (days === 1) return "yesterday";
  return d.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    ...(d.getFullYear() !== today.getFullYear() && { year: "numeric" }),
  });
}
