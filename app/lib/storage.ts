// Small localStorage helpers. Every call is wrapped: storage can be full,
// disabled, or (during pre-rendering) missing.

// Keys keep the old "treadmillie" prefix so saved routes and settings survive the rename.
const ROUTE_KEY = "treadmillie:route";
const SPOT_KEY = "treadmillie:spot";
const SETTINGS_KEY = "treadmillie:settings";

function get<T>(key: string): T | null {
  try {
    const v = globalThis.localStorage?.getItem(key);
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
