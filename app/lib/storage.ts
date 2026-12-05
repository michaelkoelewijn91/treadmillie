// Small localStorage helpers. Every call is wrapped: storage can be full,
// disabled, or (during pre-rendering) missing.

const ROUTE_KEY = "inclinist:route";
const SPOT_KEY = "inclinist:spot";
const SETTINGS_KEY = "inclinist:settings";
const DEBUG_KEY = "inclinist:debug";

// The app used to be called Treadmillie, then Trailrunner. Data saved under an
// old prefix is moved to the new key the first time it is read, so nothing is
// lost. The newest old name wins if both are there.
const LEGACY_PREFIXES = ["trailrunner:", "treadmillie:"];

function migrateLegacy(storage: Storage, key: string): string | null {
  const name = key.slice(key.indexOf(":") + 1);
  let found: string | null = null;
  for (const prefix of LEGACY_PREFIXES) {
    const v = storage.getItem(prefix + name);
    if (v === null) continue;
    found ??= v;
    storage.removeItem(prefix + name);
  }
  if (found !== null) storage.setItem(key, found);
  return found;
}

function get<T>(key: string): T | null {
  try {
    const storage = globalThis.localStorage;
    if (!storage) return null;
    const v = storage.getItem(key) ?? migrateLegacy(storage, key);
    return v ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
}

function set(key: string, value: unknown) {
  try {
    if (value === null) globalThis.localStorage?.removeItem(key);
    else globalThis.localStorage?.setItem(key, JSON.stringify(value));
  } catch {
    /* full or disabled: the app works without it */
  }
}

/** The last loaded GPX file, so a reload (or tomorrow) starts with it. */
export interface StoredRoute {
  fileName: string;
  text: string;
  /** the name given in the route library, if it was renamed there */
  name?: string;
  /** where it came from, for the route library */
  source?: "upload" | "builder";
  /** don't add it to the route library on reload: it's already there (or was deleted
   * there), or it's a built loop that wasn't saved */
  saved?: boolean;
  /** the boss climb this route is, so a reload goes back to the fight */
  bossId?: string;
}
export const loadStoredRoute = () => get<StoredRoute>(ROUTE_KEY);
export const storeRoute = (r: StoredRoute | null) => set(ROUTE_KEY, r);

/** Where an unfinished run stopped, per route. */
interface StoredSpot {
  routeKey: string;
  distM: number;
}
export function loadSpot(routeKey: string): number | null {
  const s = get<StoredSpot>(SPOT_KEY);
  return s && s.routeKey === routeKey ? s.distM : null;
}
export const storeSpot = (routeKey: string, distM: number) => set(SPOT_KEY, { routeKey, distM });
export const clearSpot = () => set(SPOT_KEY, null);

export const loadStoredSettings = <T>() => get<Partial<T>>(SETTINGS_KEY);
export const storeSettings = (s: unknown) => set(SETTINGS_KEY, s);

/** The route builder's last start point, map zoom and choices. */
export interface StoredBuilder {
  lat: number;
  lon: number;
  zoom: number;
  place?: string;
  distanceKm: string;
  surface: "trails" | "roads";
}
const BUILDER_KEY = "inclinist:builder";
export const loadBuilder = () => get<StoredBuilder>(BUILDER_KEY);
export const storeBuilder = (b: StoredBuilder) => set(BUILDER_KEY, b);

/** How the run screen's route stage looks: the elevation profile or the 3D flyover, and its options. */
export interface StoredStage {
  view: "profile" | "3d";
  mode: "chase" | "top" | "peak";
  imagery: "map" | "night" | "satellite";
  /** "auto" picks lite on small screens */
  detail: "auto" | "hd" | "lite";
  /** 3D terrain exaggeration, 1 = true height */
  relief: number;
}
const STAGE_KEY = "inclinist:stage";
export const DEFAULT_STAGE: StoredStage = {
  view: "profile",
  mode: "chase",
  imagery: "map",
  detail: "auto",
  relief: 1.4,
};
/** The relief slider's range. */
export const RELIEF_MIN = 1;
export const RELIEF_MAX = 2.5;
export const loadStage = (): StoredStage => {
  const s = { ...DEFAULT_STAGE, ...get<Partial<StoredStage>>(STAGE_KEY) };
  const r = Number(s.relief);
  return { ...s, relief: Number.isFinite(r) ? Math.min(Math.max(r, RELIEF_MIN), RELIEF_MAX) : DEFAULT_STAGE.relief };
};
export const storeStage = (s: StoredStage) => set(STAGE_KEY, s);

/** Debug mode (simulated runs), switched with ?debug=1 / ?debug=0. */
export const loadDebug = () => get<boolean>(DEBUG_KEY) === true;
export const storeDebug = (on: boolean) => set(DEBUG_KEY, on || null);
