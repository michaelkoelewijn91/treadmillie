// The route library: every GPX you load or build, kept in this browser's
// IndexedDB with your stats per route. Route details and the GPX text live in
// separate stores, so listing the library never reads the (large) GPX files.

import type { GpxRoute } from "./gpx";

export type RouteSource = "upload" | "builder";

/** One attempt at a route, finished or not. */
export interface RunRecord {
  /** wall-clock start, ms since the epoch */
  at: number;
  /** metres along the route where the run started and stopped */
  startM: number;
  endM: number;
  /** active (not paused) seconds */
  elapsedS: number;
  finished: boolean;
  /** active seconds at each full km from the start of the route (for a ghost runner later) */
  splits: number[];
}

export interface LibraryRoute {
  /** hash of the GPX text, so loading the same file twice keeps one entry */
  id: string;
  name: string;
  fileName: string;
  source: RouteSource;
  addedAt: number;
  lastUsedAt: number;
  starred: boolean;
  distanceM: number;
  ascentM: number;
  /** ~60 elevations along the route, for the mini profile */
  profile: number[];
  runs: RunRecord[];
}

export interface RouteStats {
  runs: number;
  /** fastest finished run from the start, active seconds */
  bestS: number | null;
  last: RunRecord | null;
}

// Kept from the app's old name (Trailrunner): renaming the database would
// start an empty one and hide every saved route. Nobody sees this name.
const DB_NAME = "trailrunner";
const DB_VERSION = 2;
/** boss climbs: progress per climb, and the fetched route (see boss-store.ts) */
export const BOSSES = "bosses";
const ROUTES = "routes";
const GPX = "gpx";
const PROFILE_POINTS = 60;
/** a run shorter than this (both ways) isn't worth recording */
const MIN_RUN_S = 60;
const MIN_RUN_M = 200;
/** a run that started this close to the start counts as a full attempt */
const FROM_START_M = 50;

// ---------- small IndexedDB helpers ----------

let dbPromise: Promise<IDBDatabase> | null = null;

export function openDb(): Promise<IDBDatabase> {
  if (!globalThis.indexedDB) return Promise.reject(new Error("This browser can't store routes."));
  dbPromise ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(ROUTES)) db.createObjectStore(ROUTES, { keyPath: "id" });
      if (!db.objectStoreNames.contains(GPX)) db.createObjectStore(GPX);
      if (!db.objectStoreNames.contains(BOSSES)) db.createObjectStore(BOSSES, { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }).catch((err) => {
    dbPromise = null;
    throw err;
  });
  return dbPromise;
}

export const done = <T>(req: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

export const committed = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });

async function getMeta(id: string): Promise<LibraryRoute | undefined> {
  const db = await openDb();
  return done(db.transaction(ROUTES).objectStore(ROUTES).get(id) as IDBRequest<LibraryRoute | undefined>);
}

async function putMeta(r: LibraryRoute, gpx?: string) {
  const db = await openDb();
  const tx = db.transaction(gpx === undefined ? [ROUTES] : [ROUTES, GPX], "readwrite");
  tx.objectStore(ROUTES).put(r);
  if (gpx !== undefined) tx.objectStore(GPX).put(gpx, r.id);
  await committed(tx);
}

/** Change one route's details; returns the new record, or null if it's gone. */
async function update(id: string, fn: (r: LibraryRoute) => LibraryRoute): Promise<LibraryRoute | null> {
  const r = await getMeta(id);
  if (!r) return null;
  const next = fn(r);
  await putMeta(next);
  changed();
  return next;
}

// ---------- change notifications (for the setup screen's list) ----------

const listeners = new Set<() => void>();
export function onLibraryChange(fn: () => void) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}
function changed() {
  for (const fn of listeners) fn();
}

// ---------- public API ----------

/**
 * A short, stable id for a GPX text (53-bit cyrb53 hash plus the length).
 * Synchronous, and works without a secure context.
 */
export function routeId(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const hash = 4294967296 * (2097151 & h2) + (h1 >>> 0);
  return hash.toString(36) + "-" + text.length.toString(36);
}

/** Every route, starred first, then the most recently used. */
export async function listRoutes(): Promise<LibraryRoute[]> {
  const db = await openDb();
  const all = await done(db.transaction(ROUTES).objectStore(ROUTES).getAll() as IDBRequest<LibraryRoute[]>);
  return all.sort((a, b) => Number(b.starred) - Number(a.starred) || b.lastUsedAt - a.lastUsedAt);
}

/** Whether this GPX text is already in the library. */
export const hasRoute = async (text: string) => !!(await getMeta(routeId(text)));

export async function loadGpxText(id: string): Promise<string | undefined> {
  const db = await openDb();
  return done(db.transaction(GPX).objectStore(GPX).get(id) as IDBRequest<string | undefined>);
}

const downsample = (ele: number[], n = PROFILE_POINTS) =>
  ele.length <= n
    ? ele.map((e) => Math.round(e))
    : Array.from({ length: n }, (_, i) => Math.round(ele[Math.round((i * (ele.length - 1)) / (n - 1))]));

/**
 * Add a route to the library, or mark it as just used if it's already there.
 * Returns the stored record, so a renamed route keeps its new name.
 */
export async function saveRoute(text: string, route: GpxRoute, source: RouteSource): Promise<LibraryRoute> {
  const id = routeId(text);
  const now = Date.now();
  const existing = await getMeta(id);
  if (existing) {
    const next = { ...existing, lastUsedAt: now };
    await putMeta(next);
    changed();
    return next;
  }
  const r: LibraryRoute = {
    id,
    name: route.name,
    fileName: route.fileName,
    source,
    addedAt: now,
    lastUsedAt: now,
    starred: false,
    distanceM: route.total,
    ascentM: route.ascent,
    profile: downsample(route.ele),
    runs: [],
  };
  await putMeta(r, text);
  changed();
  return r;
}

export const renameRoute = (id: string, name: string) => update(id, (r) => ({ ...r, name: name.trim() || r.name }));
export const setStarred = (id: string, starred: boolean) => update(id, (r) => ({ ...r, starred }));

export async function deleteRoute(id: string) {
  const db = await openDb();
  const tx = db.transaction([ROUTES, GPX], "readwrite");
  tx.objectStore(ROUTES).delete(id);
  tx.objectStore(GPX).delete(id);
  await committed(tx);
  changed();
}

/** Record a finished or stopped run. Very short runs (a false start) are skipped. */
export async function recordRun(id: string, run: RunRecord) {
  if (run.elapsedS < MIN_RUN_S && run.endM - run.startM < MIN_RUN_M) return;
  await update(id, (r) => ({ ...r, runs: [...r.runs, run] }));
}

export function routeStats(r: LibraryRoute): RouteStats {
  let bestS: number | null = null;
  let last: RunRecord | null = null;
  for (const run of r.runs) {
    if (run.finished && run.startM <= FROM_START_M && (bestS === null || run.elapsedS < bestS)) bestS = run.elapsedS;
    if (!last || run.at > last.at) last = run;
  }
  return { runs: r.runs.length, bestS, last };
}

// ---------- export / import ----------

/** Exports made before the rename say "trailrunner"; both are accepted. */
const EXPORT_APPS = ["inclinist", "trailrunner"];

interface ExportFile {
  app: "inclinist" | "trailrunner";
  kind: "route-library";
  version: 1;
  exportedAt: string;
  routes: (LibraryRoute & { gpx: string })[];
}

/** The whole library, GPX files included, as one JSON file. */
export async function exportLibrary(): Promise<Blob> {
  const routes = await listRoutes();
  const withGpx = await Promise.all(routes.map(async (r) => ({ ...r, gpx: (await loadGpxText(r.id)) ?? "" })));
  const file: ExportFile = {
    app: "inclinist",
    kind: "route-library",
    version: 1,
    exportedAt: new Date().toISOString(),
    routes: withGpx.filter((r) => r.gpx),
  };
  return new Blob([JSON.stringify(file)], { type: "application/json" });
}

const runKey = (run: RunRecord) => `${run.at}|${run.startM}|${run.endM}`;

/**
 * Merge an exported library into this one. Routes already here keep their
 * name; stars and runs from both sides are kept. Returns how many routes were new.
 */
export async function importLibrary(text: string): Promise<{ added: number; merged: number }> {
  let file: ExportFile;
  try {
    file = JSON.parse(text);
  } catch {
    throw new Error("That file isn't a route library export.");
  }
  if (!EXPORT_APPS.includes(file?.app) || file.kind !== "route-library" || !Array.isArray(file.routes))
    throw new Error("That file isn't a route library export.");

  let added = 0;
  let merged = 0;
  for (const { gpx, ...incoming } of file.routes) {
    if (typeof gpx !== "string" || !gpx || typeof incoming.name !== "string") continue;
    const id = routeId(gpx);
    const existing = await getMeta(id);
    if (existing) {
      const seen = new Set(existing.runs.map(runKey));
      await putMeta({
        ...existing,
        starred: existing.starred || !!incoming.starred,
        lastUsedAt: Math.max(existing.lastUsedAt, incoming.lastUsedAt || 0),
        runs: [...existing.runs, ...(incoming.runs ?? []).filter((run) => !seen.has(runKey(run)))].sort(
          (a, b) => a.at - b.at,
        ),
      });
      merged++;
    } else {
      await putMeta(
        {
          id,
          name: incoming.name,
          fileName: incoming.fileName ?? "route.gpx",
          source: incoming.source === "builder" ? "builder" : "upload",
          addedAt: incoming.addedAt || Date.now(),
          lastUsedAt: incoming.lastUsedAt || Date.now(),
          starred: !!incoming.starred,
          distanceM: Number(incoming.distanceM) || 0,
          ascentM: Number(incoming.ascentM) || 0,
          profile: Array.isArray(incoming.profile) ? incoming.profile : [],
          runs: Array.isArray(incoming.runs) ? incoming.runs : [],
        },
        gpx,
      );
      added++;
    }
  }
  changed();
  return { added, merged };
}
