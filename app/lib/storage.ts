// Small localStorage helpers. Every call is wrapped: storage can be full,
// disabled, or (during pre-rendering) missing.

const ROUTE_KEY = "inclinist:route";
const SPOT_KEY = "inclinist:spot";
const SETTINGS_KEY = "inclinist:settings";
const DEBUG_KEY = "inclinist:debug";

function get<T>(key: string): T | null {
  try {
    const storage = globalThis.localStorage;
    if (!storage) return null;
    const v = storage.getItem(key);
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
  source?: "upload" | "builder" | "pack";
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
  view: "profile" | "3d" | "video";
  mode: "chase" | "top" | "peak";
  imagery: "map" | "night";
  /** "auto" picks lite on small screens */
  detail: "auto" | "hd" | "lite";
  /** 3D terrain exaggeration, 1 = true height */
  relief: number;
  /** the Video view's sound is on unless muted here */
  videoMuted: boolean;
}
const STAGE_KEY = "inclinist:stage";
export const DEFAULT_STAGE: StoredStage = {
  view: "profile",
  mode: "chase",
  imagery: "map",
  detail: "auto",
  relief: 1.4,
  videoMuted: false,
};
/** The relief slider's range. */
export const RELIEF_MIN = 1;
export const RELIEF_MAX = 2.5;
export const loadStage = (): StoredStage => {
  const s = { ...DEFAULT_STAGE, ...get<Partial<StoredStage>>(STAGE_KEY) };
  const r = Number(s.relief);
  // Satellite was dropped: a saved choice of it (or anything unknown) goes back to Map
  const imagery = s.imagery === "night" ? "night" : "map";
  return { ...s, imagery, relief: Number.isFinite(r) ? Math.min(Math.max(r, RELIEF_MIN), RELIEF_MAX) : DEFAULT_STAGE.relief };
};
export const storeStage = (s: StoredStage) => set(STAGE_KEY, s);

/** Debug mode (simulated runs), switched with ?debug=1 / ?debug=0. */
export const loadDebug = () => get<boolean>(DEBUG_KEY) === true;
export const storeDebug = (on: boolean) => set(DEBUG_KEY, on || null);

/** The YouTube link for the run screen's Video view, per route, and the last one pasted for routes without one. */
interface StoredVideos {
  last?: string;
  byRoute: Record<string, string>;
}
const VIDEOS_KEY = "inclinist:videos";
export function loadVideo(routeKey: string | null): string {
  const v = get<StoredVideos>(VIDEOS_KEY);
  if (!v) return "";
  return (routeKey && v.byRoute?.[routeKey]) || v.last || "";
}
export function storeVideo(routeKey: string | null, url: string) {
  const v = get<StoredVideos>(VIDEOS_KEY) ?? { byRoute: {} };
  const byRoute = { ...v.byRoute };
  if (routeKey) {
    if (url) byRoute[routeKey] = url;
    else delete byRoute[routeKey];
  }
  set(VIDEOS_KEY, { last: url || undefined, byRoute });
}

const OPEN_KEY = "inclinist:open";

/** Which setup boxes are open, by name. A box that isn't listed uses its default. */
export const loadOpen = (): Record<string, boolean> => get<Record<string, boolean>>(OPEN_KEY) ?? {};
export const storeOpen = (name: string, open: boolean) => set(OPEN_KEY, { ...loadOpen(), [name]: open });
