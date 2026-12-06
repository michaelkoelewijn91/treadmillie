import { useEffect, useRef, useState } from "react";
import { km } from "~/lib/format";
import type { Inclinist, Snapshot } from "~/lib/inclinist";
import { routeStats, type LibraryRoute } from "~/lib/library";
import { fullName, legName, PACKS, type PackLeg, type RoutePack } from "~/lib/packs";
import { CheckIcon, CloseIcon, FlagIcon } from "./icons";
import { Sparkline, statsLine, useLibrary } from "./RouteLibrary";

const thousands = (n: number) => Math.round(n).toLocaleString("en-US");

/**
 * The "Route packs" button on the setup screen, and the modal that lists each
 * pack's legs. Picking a leg loads it (and adds it to the route library).
 */
export function RoutePacksButton({ runner, s, className }: { runner: Inclinist; s: Snapshot; className: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className}>
        <FlagIcon size={16} />
        Route packs
      </button>
      <dialog
        ref={dialog}
        onClose={() => setOpen(false)}
        aria-labelledby="packs-title"
        className="m-auto max-h-[min(880px,calc(100dvh-32px))] w-[min(1000px,calc(100vw-32px))] rounded-[28px] bg-panel p-0 text-white backdrop:bg-night/80"
      >
        {open && <PacksPanel runner={runner} s={s} onClose={() => setOpen(false)} />}
      </dialog>
    </>
  );
}

function PacksPanel({ runner, s, onClose }: { runner: Inclinist; s: Snapshot; onClose: () => void }) {
  const { routes } = useLibrary();
  const byId = new Map((routes ?? []).map((r) => [r.id, r]));
  const loadedId = s.route ? s.libraryId : null;
  // open on the pack of the loaded route, if it's from one
  const [packId, setPackId] = useState(
    () =>
      PACKS.find((p) => p.full.id === loadedId || p.legs.some((l) => l.id === loadedId))?.id ?? PACKS[0].id,
  );
  const pack = PACKS.find((p) => p.id === packId) ?? PACKS[0];
  const pick = (pack: RoutePack, r: Parameters<Inclinist["loadPackRoute"]>[1], name: string) => {
    void runner.loadPackRoute(pack, r, name);
    onClose();
  };

  return (
    <div className="flex max-h-[inherit] flex-col gap-4 p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="packs-title" className="text-2xl font-extrabold tracking-[-0.02em]">
            Route packs
          </h2>
          <p className="mt-1 text-sm text-haze">
            Famous courses, ready to run: split into legs, with the real trail and elevation. Tap a leg to load it.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="flex size-10 flex-none cursor-pointer items-center justify-center rounded-full bg-raised text-haze hover:text-white"
        >
          <CloseIcon size={18} />
        </button>
      </div>

      <div role="tablist" aria-label="Packs" className="flex flex-wrap gap-2">
        {PACKS.map((p) => (
          <button
            key={p.id}
            type="button"
            role="tab"
            aria-selected={p.id === pack.id}
            onClick={() => setPackId(p.id)}
            className={`inline-flex h-10 cursor-pointer items-center rounded-full px-4 text-sm font-bold transition-colors ${p.id === pack.id ? "bg-lime text-night" : "bg-raised text-white hover:bg-raised-hi"}`}
          >
            {p.name}
          </button>
        ))}
      </div>

      <div role="tabpanel" className="-mx-1 flex min-h-0 flex-col gap-6 overflow-y-auto px-1 py-1">
        <PackSection
          key={pack.id}
          pack={pack}
          byId={byId}
          loadedId={loadedId}
          onPick={(r, name) => pick(pack, r, name)}
        />
      </div>
    </div>
  );
}

function PackSection({
  pack,
  byId,
  loadedId,
  onPick,
}: {
  pack: RoutePack;
  byId: Map<string, LibraryRoute>;
  loadedId: string | null;
  onPick: (r: RoutePack["full"], name: string) => void;
}) {
  const finished = (id: string) => !!byId.get(id)?.runs.some((run) => run.finished);
  const done = pack.legs.filter((l) => finished(l.id)).length;
  const full = pack.full;
  const fullLib = byId.get(full.id);

  return (
    <section aria-labelledby={`pack-${pack.id}`} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-stretch gap-4 rounded-3xl bg-raised p-4">
        <div className="flex min-w-[260px] flex-1 flex-col justify-between gap-3">
          <div>
            <h3 id={`pack-${pack.id}`} className="text-xl font-extrabold">
              {pack.name}
              <span className="ml-2 text-sm font-semibold text-haze">{pack.title}</span>
            </h3>
            <p className="mt-1 text-sm text-haze">{pack.blurb}</p>
          </div>
          <p className="text-sm text-mist">
            <strong className="font-bold text-white">{pack.legs.length} legs</strong> ·{" "}
            {km(full.km * 1000, 0)} km · +{thousands(full.gainM)} m ·{" "}
            <span className={done > 0 ? "font-bold text-lime" : ""}>
              {done} of {pack.legs.length} run
            </span>
          </p>
        </div>
        <button
          type="button"
          onClick={() => onPick(full, fullName(pack))}
          title={`Load the full ${pack.name} course`}
          className={`flex w-[min(100%,380px)] cursor-pointer flex-col gap-2 rounded-2xl bg-panel p-3 text-left transition-colors hover:bg-night ${full.id === loadedId ? "outline-2 outline-lime" : ""}`}
        >
          <Sparkline profile={full.profile} className="h-16 w-full" />
          <span className="flex items-center justify-between gap-2 text-[13px]">
            <span className="font-bold">The full course</span>
            <span className="text-mist">{fullLib ? statsLine(routeStats(fullLib)) : "All legs in one go"}</span>
          </span>
        </button>
      </div>

      <ol className="grid grid-cols-1 gap-2 md:grid-cols-2">
        {pack.legs.map((leg) => (
          <LegRow
            key={leg.file}
            leg={leg}
            lib={byId.get(leg.id)}
            done={finished(leg.id)}
            loaded={leg.id === loadedId}
            onPick={() => onPick(leg, legName(pack, leg))}
          />
        ))}
      </ol>

      <p className="text-xs text-mist">{pack.credit}</p>
    </section>
  );
}

function LegRow(p: { leg: PackLeg; lib?: LibraryRoute; done: boolean; loaded: boolean; onPick: () => void }) {
  const { leg, lib } = p;
  return (
    <li>
      <button
        type="button"
        onClick={p.onPick}
        aria-current={p.loaded || undefined}
        className={`flex w-full cursor-pointer items-center gap-3 rounded-2xl bg-raised p-2.5 text-left transition-colors hover:bg-raised-hi ${p.loaded ? "outline-2 outline-lime" : ""}`}
      >
        <span
          className={`flex size-9 flex-none items-center justify-center rounded-full text-sm font-extrabold ${p.done ? "bg-lime text-night" : "bg-panel text-haze"}`}
          aria-label={p.done ? `Leg ${leg.n}, run` : `Leg ${leg.n}`}
        >
          {p.done ? <CheckIcon size={16} /> : leg.n}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2">
            <span className="text-[15px] leading-snug font-bold">
              {leg.from} <span className="text-mist">→</span> {leg.to}
            </span>
            {p.loaded && (
              <span className="flex-none rounded-full bg-lime px-2 py-0.5 text-[11px] font-bold text-night">Loaded</span>
            )}
          </span>
          <span className="block text-[13px] text-haze">
            {km(leg.km * 1000, 1)} km · +{thousands(leg.gainM)} m · −{thousands(leg.lossM)} m
          </span>
          <span className="block truncate text-[13px] text-mist">
            {lib && lib.runs.length > 0
              ? statsLine(routeStats(lib))
              : leg.via.length > 0
                ? `Over ${leg.via.join(", ")}`
                : `Top ${thousands(leg.maxEle)} m`}
          </span>
        </span>
        <Sparkline profile={leg.profile} className="h-10 w-24 flex-none" />
      </button>
    </li>
  );
}
