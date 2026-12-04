import { minSec, num } from "./format";
import type { TreadmillData } from "./ftms";
import type { Snapshot } from "./trail-runner";

export interface TileData {
  label: string;
  value: string | number;
  /** highlighted (wiggling coral) tile */
  hi?: boolean;
}

const FIELDS: [keyof TreadmillData, string, (v: number) => string | number][] = [
  ["speedKmh", "💨 Speed (km/h)", (v) => v.toFixed(1)],
  ["inclinePct", "📐 Incline (%)", (v) => v.toFixed(1)],
  ["distanceM", "👣 Distance (m)", (v) => v],
  ["elapsedS", "⏱️ Time", minSec],
  ["heartRate", "❤️ Heart rate", (v) => v],
  ["kcal", "🔥 kcal", (v) => v],
];

/** Which stat tiles to show, in order, for the current state. */
export function buildTiles(s: Snapshot): TileData[] {
  const { treadmill: state, watch, route } = s;
  const useWatch = s.activeSource === "watch" && s.watchConnected;

  const tiles: TileData[] = FIELDS.filter(([k]) => state[k] !== undefined && !(useWatch && k === "distanceM")).map(
    ([k, label, f]) => ({ label, value: f(state[k]!) }),
  );
  if (useWatch)
    tiles.splice(Math.min(2, tiles.length), 0, { label: "⌚ Distance (m)", value: Math.round(watch.totalM || 0) });

  if (route && (s.following || s.routeDist > 0)) {
    tiles.unshift(
      { label: "🏔️ Route grade (%)", value: s.currentGrade !== null ? s.currentGrade.toFixed(1) : "–" },
      { label: "🎯 Target incline (%)", value: s.targetIncline !== null ? s.targetIncline.toFixed(1) : "–", hi: true },
      { label: "🏁 Remaining (km)", value: ((route.total - s.routeDist) / 1000).toFixed(2) },
    );
  }

  if (watch.speedKmh !== undefined) {
    const sp = watch.speedKmh * (num(s.settings.watchCal, 100) / 100);
    const secs = sp > 0.5 ? Math.round(3600 / sp) : null; // seconds per km
    tiles.push(
      { label: "⌚ Watch pace (/km)", value: secs ? minSec(secs) : "–" },
      { label: "⌚ Watch speed (km/h)", value: sp.toFixed(1) },
      { label: "👟 Cadence", value: watch.cadence ?? "–" },
    );
    if (watch.heartRate && state.heartRate === undefined)
      tiles.push({ label: "❤️ Heart rate", value: watch.heartRate });
  }
  return tiles;
}
