// Boss climb progress, kept in this browser's IndexedDB next to the route
// library: each climb's fetched route (GPX text), its attempts and best time,
// and the checkpoint an unfinished fight stopped at.

import type { RouteResponse } from "../../worker/route";
import { bossVersion, checkClimb, RANKS, type BossDef, type Rank } from "./bosses";
import { parseGpx } from "./gpx";
import { toGpx } from "./gpx-write";
import { BOSSES, committed, done, openDb } from "./library";

export interface BossAttempt {
  /** wall-clock start of the run that reached the top, ms since the epoch */
  at: number;
  /** boss time: from the bottom to the top, checkpoint time carried over included */
  timeS: number;
  rank: Rank;
  /** finished after resuming from a checkpoint */
  fromCheckpoint: boolean;
}

export interface BossCheckpoint {
  name: string;
  /** metres along the climb */
  m: number;
  /** boss time when you passed it */
  s: number;
}

export interface BossRecord {
  id: string;
  /** the climb's route as GPX, and the points it was fetched for */
  gpx?: string;
  version?: string;
  attempts: BossAttempt[];
  checkpoint: BossCheckpoint | null;
}

export const emptyRecord = (id: string): BossRecord => ({ id, attempts: [], checkpoint: null });

export const bestAttempt = (r: BossRecord | null | undefined): BossAttempt | null =>
  r?.attempts.reduce<BossAttempt | null>((b, a) => (!b || a.timeS < b.timeS ? a : b), null) ?? null;

export const bestRank = (r: BossRecord | null | undefined): Rank | null =>
  r?.attempts.reduce<Rank | null>(
    (b, a) => (!b || RANKS.indexOf(a.rank) > RANKS.indexOf(b) ? a.rank : b),
    null,
  ) ?? null;

export const isDefeated = (r: BossRecord | null | undefined) => !!r?.attempts.length;

// ---------- change notifications ----------

const listeners = new Set<() => void>();
export function onBossChange(fn: () => void) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}
const changed = () => listeners.forEach((fn) => fn());

// ---------- reads and writes ----------

export async function getBossRecord(id: string): Promise<BossRecord> {
  const db = await openDb();
  const r = await done(db.transaction(BOSSES).objectStore(BOSSES).get(id) as IDBRequest<BossRecord | undefined>);
  return r ?? emptyRecord(id);
}

/** Every climb's record (without the GPX text), by id. */
export async function listBossRecords(): Promise<Map<string, BossRecord>> {
  const db = await openDb();
  const all = await done(db.transaction(BOSSES).objectStore(BOSSES).getAll() as IDBRequest<BossRecord[]>);
  return new Map(all.map(({ gpx: _gpx, ...r }) => [r.id, r]));
}

async function updateRecord(id: string, fn: (r: BossRecord) => BossRecord): Promise<BossRecord> {
  const db = await openDb();
  const tx = db.transaction(BOSSES, "readwrite");
  const store = tx.objectStore(BOSSES);
  const cur = (await done(store.get(id) as IDBRequest<BossRecord | undefined>)) ?? emptyRecord(id);
  const next = fn(cur);
  store.put(next);
  await committed(tx);
  changed();
  return next;
}

export const addAttempt = (id: string, a: BossAttempt) =>
  updateRecord(id, (r) => ({ ...r, attempts: [...r.attempts, a], checkpoint: null }));

export const saveCheckpoint = (id: string, cp: BossCheckpoint | null) =>
  updateRecord(id, (r) => ({ ...r, checkpoint: cp }));

/** Fetches in flight, by climb id: a second open while the first is still loading shares it. */
const inFlight = new Map<string, Promise<string>>();

/**
 * The climb's route as GPX: the kept copy, or fetched from /api/climb (and
 * then kept). Throws with a readable message.
 */
export function loadBossGpx(def: BossDef): Promise<string> {
  let p = inFlight.get(def.id);
  if (!p) {
    p = fetchBossGpx(def).finally(() => inFlight.delete(def.id));
    inFlight.set(def.id, p);
  }
  return p;
}

async function fetchBossGpx(def: BossDef): Promise<string> {
  const version = bossVersion(def);
  const rec = await getBossRecord(def.id).catch(() => null);
  if (rec?.gpx && rec.version === version) return rec.gpx;

  let res: Response;
  try {
    res = await fetch("/api/climb", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ points: def.points, profile: def.profile }),
    });
  } catch {
    throw new Error("Can't reach the server to fetch this climb. Check your connection.");
  }
  const data = (await res.json().catch(() => null)) as (RouteResponse & { error?: string }) | null;
  if (res.status === 404) throw new Error("Climbs are fetched by the server: run the app with `pnpm preview` or deployed.");
  if (!res.ok || !data?.points) throw new Error(data?.error ?? `The server answered ${res.status}.`);

  const gpx = toGpx(`${def.name} from ${def.from}`, data.points);
  const parsed = parseGpx(gpx, `${def.id}.gpx`);
  const problem = checkClimb(def, parsed.total, parsed.ascent);
  if (problem) throw new Error(`The route for ${def.name} ${problem}, so it was left out. Its map points need a fix.`);

  await updateRecord(def.id, (r) => ({ ...r, gpx, version })).catch(() => {
    /* still usable this time */
  });
  return gpx;
}
