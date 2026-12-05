import { useEffect, useState } from "react";
import { km } from "~/lib/format";
import type { GpxRoute } from "~/lib/gpx";
import { RELIEF_MAX, RELIEF_MIN, type StoredStage } from "~/lib/storage";
import { Flyover, type FlyoverMarker } from "./Flyover";
import { ProfileChart } from "./ProfileChart";

// The run screen's route stage in 3D: the flyover filling the stage, its
// view and map controls, and a slim elevation strip along the bottom.

const MODES: [StoredStage["mode"], string, string][] = [
  ["chase", "Chase", "Chase camera behind you"],
  ["top", "Top", "Top-down, heading up"],
  ["peak", "Peak", "Look ahead to the next summit"],
];
const IMAGERY: [StoredStage["imagery"], string][] = [
  ["map", "Map"],
  ["night", "Night"],
  ["satellite", "Satellite"],
];

const SMALL = "(max-width: 640px)";
const pill = "h-10 cursor-pointer rounded-full bg-night/85 px-3.5 text-[13px] font-semibold text-haze hover:bg-raised";

/** True on phone-sized screens: they get the lite flyover unless set otherwise. */
function useSmallScreen() {
  const [small, setSmall] = useState(() => typeof window !== "undefined" && window.matchMedia(SMALL).matches);
  useEffect(() => {
    const mq = window.matchMedia(SMALL);
    const on = () => setSmall(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return small;
}

export function FlyoverStage({
  route,
  posM,
  speedKmh,
  moving,
  stage,
  onStage,
  markers,
}: {
  route: GpxRoute;
  posM: number;
  speedKmh: number | undefined;
  moving: boolean;
  stage: StoredStage;
  onStage: (s: StoredStage) => void;
  markers?: FlyoverMarker[];
}) {
  const small = useSmallScreen();
  const lite = stage.detail === "auto" ? small : stage.detail === "lite";
  const imageryIdx = Math.max(
    IMAGERY.findIndex(([v]) => v === stage.imagery),
    0,
  );

  return (
    <>
      <Flyover
        route={route}
        distM={posM}
        speedKmh={speedKmh}
        moving={moving}
        mode={stage.mode}
        imagery={stage.imagery}
        lite={lite}
        relief={stage.relief}
        markers={markers}
        className="absolute inset-0"
      />
      {/* keep the overlaid text readable on any map */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-44 bg-linear-to-b from-night/80 to-transparent"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-linear-to-t from-night/85 to-transparent"
      />

      <div className="absolute inset-x-4 bottom-[86px] z-[2] flex items-center justify-between gap-2 sm:inset-x-6">
        <Segmented
          label="Camera"
          value={stage.mode}
          options={MODES.map(([v, l, title]) => ({ v, l, title }))}
          onChange={(mode) => onStage({ ...stage, mode })}
        />
        <div className="flex items-center gap-2">
          <div className="hidden sm:block">
            <Segmented
              label="Map"
              value={stage.imagery}
              options={IMAGERY.map(([v, l]) => ({ v, l }))}
              onChange={(imagery) => onStage({ ...stage, imagery })}
            />
          </div>
          {/* phones: one button that steps through the maps */}
          <button
            type="button"
            onClick={() => onStage({ ...stage, imagery: IMAGERY[(imageryIdx + 1) % IMAGERY.length][0] })}
            aria-label={`Map: ${IMAGERY[imageryIdx][1]}. Tap for ${IMAGERY[(imageryIdx + 1) % IMAGERY.length][1]}.`}
            className={`${pill} sm:hidden`}
          >
            {IMAGERY[imageryIdx][1] === "Satellite" ? "Sat" : IMAGERY[imageryIdx][1]}
          </button>
          <ReliefControl value={stage.relief} onChange={(relief) => onStage({ ...stage, relief })} />
          <button
            type="button"
            onClick={() => onStage({ ...stage, detail: lite ? "hd" : "lite" })}
            aria-pressed={lite}
            title={
              lite
                ? "Lite: lighter terrain and 30 fps, for phones. Tap for full detail."
                : "Full detail. Tap for lite (phones)."
            }
            className={pill}
          >
            {lite ? "Lite" : "HD"}
          </button>
        </div>
      </div>

      <div className="absolute inset-x-0 bottom-0 z-[1] h-[78px]">
        <ProfileChart
          route={route}
          posM={posM}
          look="run"
          padTop={24}
          padBottom={20}
          fill="rgb(54 59 134 / 0.75)"
          label={`Elevation profile; you are at ${km(posM, 1)} km of ${km(route.total, 1)} km`}
          className="h-full"
        />
      </div>
    </>
  );
}

/** A pill showing the terrain exaggeration that opens a slider above it. */
function ReliefControl({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const [open, setOpen] = useState(false);
  const shown = `${value.toFixed(1)}×`;
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={`Relief ${shown}. Tap to change how much the terrain is raised.`}
        title="Relief: how much the terrain is raised"
        className={pill}
      >
        <span className="hidden sm:inline">Relief </span>
        {shown}
      </button>
      {open && (
        <div className="absolute right-0 bottom-12 flex w-56 flex-col gap-2 rounded-2xl bg-night/95 p-3 text-[13px] text-haze shadow-lg">
          <label htmlFor="fly-relief" className="flex justify-between font-semibold">
            <span>Relief</span>
            <span className="text-white">{shown}</span>
          </label>
          <input
            id="fly-relief"
            type="range"
            min={RELIEF_MIN}
            max={RELIEF_MAX}
            step={0.1}
            value={value}
            onChange={(e) => onChange(Number(e.target.value))}
            className="w-full accent-lime"
          />
          <div className="flex justify-between text-[11px] text-mist">
            <span>True height</span>
            <span>Dramatic</span>
          </div>
        </div>
      )}
    </div>
  );
}

function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { v: T; l: string; title?: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-full bg-night/85 p-1">
      {options.map((o) => (
        <button
          key={o.v}
          type="button"
          role="radio"
          aria-checked={o.v === value}
          title={o.title}
          onClick={() => onChange(o.v)}
          className={`h-8 cursor-pointer rounded-full px-3.5 text-[13px] font-semibold transition-colors ${
            o.v === value ? "bg-lime text-night" : "text-haze hover:text-white"
          }`}
        >
          {o.l}
        </button>
      ))}
    </div>
  );
}
