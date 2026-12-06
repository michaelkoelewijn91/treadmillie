import { useEffect, useRef, useState } from "react";
import { useLinger } from "./motion";
import { ZONE_COUNT, zonesProblem, zoneTop, type HrZones } from "~/lib/hr-zones";
import { HeartIcon } from "./icons";
import { btn } from "./ui";

export const ZONE_NAMES = ["Recovery", "Easy", "Steady", "Hard", "Max"];

/**
 * The "Heart-rate zones" row in the setup screen's settings, plus the modal
 * where zones are entered. Zones are optional: without them the app shows
 * heart rate but no zone information.
 */
export function ZonesSetting({ zones, onChange }: { zones: HrZones | null; onChange: (z: HrZones | null) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const shown = useLinger(open);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-mist">
      <span className="inline-flex items-center gap-2">
        <HeartIcon className="text-pink" />
        Heart-rate zones
      </span>
      {zones ? (
        <span className="text-haze">
          {zones.from.map((f, i) => (
            <span key={i} className="mr-2 whitespace-nowrap">
              <span className="font-bold text-white">Z{i + 1}</span> {f}
              {i === ZONE_COUNT - 1 ? `–${zones.max}` : ""}
            </span>
          ))}
        </span>
      ) : (
        <span>Not set (optional)</span>
      )}
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="h-9 cursor-pointer rounded-full border-2 border-track px-3.5 text-sm font-bold text-white hover:border-peri"
      >
        {zones ? "Edit" : "Add zones"}
      </button>

      <dialog
        ref={dialog}
        onClose={() => setOpen(false)}
        aria-labelledby="zones-title"
        className="m-auto w-[min(520px,calc(100vw-32px))] rounded-[28px] bg-panel p-0 text-white modal"
      >
        {shown && (
          <ZonesForm
            zones={zones}
            onCancel={() => setOpen(false)}
            onSave={(z) => {
              onChange(z);
              setOpen(false);
            }}
          />
        )}
      </dialog>
    </div>
  );
}

function ZonesForm({
  zones,
  onSave,
  onCancel,
}: {
  zones: HrZones | null;
  onSave: (z: HrZones | null) => void;
  onCancel: () => void;
}) {
  const [from, setFrom] = useState<string[]>(zones ? zones.from.map(String) : Array(ZONE_COUNT).fill(""));
  const [max, setMax] = useState(zones ? String(zones.max) : "");
  const [error, setError] = useState<string | null>(null);

  const nums = from.map(Number);
  const maxNum = Number(max);
  const preview = zonesProblem(nums, maxNum) ? null : ({ from: nums, max: maxNum } as HrZones);

  const field =
    "h-11 w-full min-w-0 rounded-xl border-0 bg-raised px-3 text-center text-lg font-extrabold text-white focus-visible:outline-3 focus-visible:outline-lime";

  return (
    <form
      method="dialog"
      className="flex flex-col gap-5 p-6.5"
      onSubmit={(e) => {
        e.preventDefault();
        const problem = zonesProblem(nums, maxNum);
        if (problem) return setError(problem);
        onSave({ from: nums as HrZones["from"], max: maxNum });
      }}
    >
      <div className="flex flex-col gap-1.5">
        <h2 id="zones-title" className="text-2xl font-extrabold tracking-[-0.02em]">
          Heart-rate zones
        </h2>
        <p className="text-sm text-haze">
          Optional. Enter where each zone starts, as your watch or coach set them. On a Garmin you'll find them in
          Garmin Connect under your heart-rate zone settings. Without zones, the run screen shows only your heart rate.
        </p>
      </div>

      <div className="grid grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-2.5">
        <span className="text-xs font-medium text-mist">Zone</span>
        <span className="text-center text-xs font-medium text-mist">Starts at (bpm)</span>
        <span className="text-right text-xs font-medium text-mist">Range</span>
        {from.map((v, i) => (
          <ZoneRow key={i} i={i}>
            <input
              type="number"
              inputMode="numeric"
              min={30}
              max={250}
              required
              aria-label={`Zone ${i + 1} starts at, bpm`}
              value={v}
              onChange={(e) => {
                const next = [...from];
                next[i] = e.target.value;
                setFrom(next);
                setError(null);
              }}
              className={field}
            />
            <span className="w-24 text-right text-sm text-mist">
              {preview ? `${preview.from[i]}–${zoneTop(preview, i)}` : "–"}
            </span>
          </ZoneRow>
        ))}
        <span className="text-sm font-bold">Max</span>
        <input
          type="number"
          inputMode="numeric"
          min={30}
          max={250}
          required
          aria-label="Maximum heart rate, bpm"
          value={max}
          onChange={(e) => {
            setMax(e.target.value);
            setError(null);
          }}
          className={field}
        />
        <span className="w-24 text-right text-sm text-mist">top of zone 5</span>
      </div>

      {error && (
        <p role="alert" className="rounded-[14px] bg-warn-bg px-3.5 py-3 text-sm text-warn">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2.5">
        {zones && (
          <button
            type="button"
            onClick={() => onSave(null)}
            className="mr-auto h-11 cursor-pointer rounded-full px-2 text-sm font-bold text-flame hover:underline"
          >
            Remove zones
          </button>
        )}
        <button type="button" onClick={onCancel} className={`${btn.outline} ml-auto h-11 px-5 text-sm`}>
          Cancel
        </button>
        <button type="submit" className={`${btn.primary} h-11 px-5 text-sm`}>
          Save zones
        </button>
      </div>
    </form>
  );
}

function ZoneRow({ i, children }: { i: number; children: React.ReactNode }) {
  return (
    <>
      <span className="text-sm whitespace-nowrap">
        <span className="font-bold">Zone {i + 1}</span> <span className="text-mist">{ZONE_NAMES[i]}</span>
      </span>
      {children}
    </>
  );
}
