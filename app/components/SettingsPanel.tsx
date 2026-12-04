import type { ReactNode } from "react";
import type { Settings, SourceSetting } from "~/lib/trail-runner";

const FIELD = "rounded-[10px] border-2 border-ink bg-cream px-1.5 py-[3px] text-[15px] font-semibold text-ink";

function Setting({ label, unit, children }: { label: string; unit?: string; children: ReactNode }) {
  return (
    <label className="rounded-[14px] border-3 border-ink bg-white px-2.5 py-1.5 shadow-pop">
      {label} {children}
      {unit && ` ${unit}`}
    </label>
  );
}

type NumericKey = Exclude<keyof Settings, "source">;

const NUMERIC: { key: NumericKey; label: string; unit: string; min: number; max: number; step: number }[] = [
  { key: "watchCal", label: "Watch calibration", unit: "%", min: 50, max: 150, step: 1 },
  { key: "scale", label: "Incline scale", unit: "%", min: 10, max: 200, step: 10 },
  { key: "maxInc", label: "Max incline", unit: "%", min: 0, max: 40, step: 0.5 },
  { key: "minInc", label: "Min incline", unit: "%", min: -3, max: 10, step: 0.5 },
  { key: "ahead", label: "Look-ahead", unit: "m", min: 0, max: 100, step: 5 },
];

export function SettingsPanel({
  settings,
  onChange,
}: {
  settings: Settings;
  onChange: (patch: Partial<Settings>) => void;
}) {
  return (
    <div className="my-3.5 flex flex-wrap gap-2.5 text-sm">
      <Setting label="Position from">
        <select
          className={FIELD}
          value={settings.source}
          onChange={(e) => onChange({ source: e.target.value as SourceSetting })}
        >
          <option value="auto">✨ Auto (watch if connected)</option>
          <option value="treadmill">🏃 Treadmill</option>
          <option value="watch">⌚ Garmin watch</option>
        </select>
      </Setting>
      {NUMERIC.map(({ key, label, unit, ...range }) => (
        <Setting key={key} label={label} unit={unit}>
          <input
            type="number"
            className={`w-16 ${FIELD}`}
            value={settings[key]}
            {...range}
            onChange={(e) => onChange({ [key]: e.target.value })}
          />
        </Setting>
      ))}
    </div>
  );
}
