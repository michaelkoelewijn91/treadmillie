import { NO_BLUETOOTH_MSG, errorMessage, getBluetooth } from "./bluetooth";
import { num } from "./format";
import type { InclineRange, TreadmillData } from "./ftms";
import { gradeAt, parseGpx, type GpxRoute } from "./gpx";
import { ascentBetween } from "./route-analysis";
import {
  clearSpot,
  loadDebug,
  loadSpot,
  loadStoredRoute,
  loadStoredSettings,
  storeRoute,
  storeDebug,
  storeSettings,
  storeSpot,
  type StoredRoute,
} from "./storage";
import { parseZones, type HrZones } from "./hr-zones";
import {
  listRoutes,
  loadGpxText,
  recordRun,
  renameRoute,
  routeId,
  saveRoute,
  type LibraryRoute,
  type RouteSource,
} from "./library";
import { Treadmill } from "./treadmill";
import { fetchPackGpx, type PackRoute, type RoutePack } from "./packs";
import { bossById, planBoss, rankFor, type BossDef, type BossPlan, type Rank } from "./bosses";
import {
  addAttempt,
  bestAttempt,
  emptyRecord,
  getBossRecord,
  loadBossGpx,
  saveCheckpoint,
  type BossCheckpoint,
  type BossRecord,
} from "./boss-store";
import { Watch, type WatchData } from "./watch";
import { counterStep } from "./odometer";

export type Source = "treadmill" | "watch";
export type SourceSetting = "auto" | Source;

/** Raw input values (strings, like the form fields hold them), plus optional heart-rate zones. */
export interface Settings {
  source: SourceSetting;
  scale: string;
  maxInc: string;
  minInc: string;
  /** optional heart-rate zones; zone info only shows when these are set */
  hrZones: HrZones | null;
}

/** Incline scale limits, in %, for the run screen's stepper. */
export const SCALE_MIN = 10;
export const SCALE_MAX = 150;
/** The incline scale as a factor, kept within the limits (older saved settings may hold up to 200%). */
export const scaleFactor = (s: Settings) => Math.min(Math.max(num(s.scale, 100), SCALE_MIN), SCALE_MAX) / 100;

export const DEFAULT_SETTINGS: Settings = {
  source: "auto", // watch if connected
  scale: "100",
  maxInc: "40",
  minInc: "-3",
  hrZones: null,
};

/**
 * One point of the run, taken every second while running. The real-world
 * position and elevation come from the route at `d` (see positionAt), so
 * they aren't stored here.
 */
export interface Sample {
  /** metres along the route */
  d: number;
  /** active seconds since the start */
  t: number;
  /** wall-clock time, ms since the epoch */
  at: number;
  hr?: number;
  /** km/h from the position source */
  speed?: number;
  /** steps per minute, if the watch sends cadence */
  cad?: number;
}

export type SessionState = "running" | "paused" | "finished" | "stopped";

export interface Session {
  state: SessionState;
  /** where on the route this run started (above 0 when resuming) */
  startDist: number;
  /** wall-clock start, ms since the epoch */
  startedAt: number;
  /** active (not paused) seconds */
  elapsedS: number;
  samples: Sample[];
  /** metres climbed on the route during this run */
  climbedM: number;
  /** kcal burnt this run, if the treadmill reports energy */
  kcal: number | null;
  hrAvg: number | null;
  hrMax: number | null;
  /** metres each device counted during this run, to compare sources */
  treadmillM: number | undefined;
  watchM: number | undefined;
  /** a simulated debug run: never saved to the library, bests or Strava */
  debug: boolean;
}

/** The debug simulator's controls. */
export interface SimState {
  /** simulated running speed, km/h */
  speedKmh: number;
  /** how many simulated seconds pass per real second */
  rate: number;
}

/** How a boss fight ended, for the recap. */
export type BossResult =
  | { kind: "defeated"; timeS: number; rank: Rank; prevBestS: number | null }
  | { kind: "stopped"; checkpoint: BossCheckpoint | null };

/** The boss climb that's loaded, if any. */
export interface BossState {
  def: BossDef;
  plan: BossPlan;
  /** progress kept on this device */
  record: BossRecord;
  /** boss time carried over from the checkpoint this fight resumed from */
  carriedS: number;
  fromCheckpoint: boolean;
  result: BossResult | null;
}

export interface Snapshot {
  status: string;
  log: string;
  settings: Settings;

  treadmillConnected: boolean;
  treadmillCanControl: boolean;
  treadmill: TreadmillData;
  incRange: InclineRange;

  watchConnected: boolean;
  watch: WatchData;

  activeSource: Source;
  route: GpxRoute | null;
  routeError: string | null;
  following: boolean;
  /** metres covered on the route */
  routeDist: number;
  targetIncline: number | null;
  currentGrade: number | null;
  /** false while the incline is set by hand */
  inclineAuto: boolean;

  /** live speed from the position source, km/h */
  speedKmh: number | undefined;
  /** live heart rate from the treadmill or the watch */
  heartRate: number | undefined;

  session: Session | null;
  /** where the last unfinished run on this route stopped, in metres */
  savedSpot: number | null;
  /** the loaded route's id in the route library */
  libraryId: string | null;

  /** the boss climb being fought, when the route is one */
  boss: BossState | null;
  /** id of a boss climb that's being fetched */
  bossLoading: string | null;
  bossError: string | null;
  /** file of a route pack leg that's being loaded */
  packLoading: string | null;

  /** debug mode (?debug=1): runs are simulated. null when it's off. */
  sim: SimState | null;
}

interface Tracker {
  /** the device's last distance reading */
  lastDist: number | null;
  lastTick: number | null;
}
const freshTrackers = (): Record<Source, Tracker> => ({
  treadmill: { lastDist: null, lastTick: null },
  watch: { lastDist: null, lastTick: null },
});

/** Minimum gap between automatic incline changes, to spare the incline motor.
 * Manual −/+ presses and switching back to auto skip it. */
const MIN_SEND_INTERVAL_MS = 10_000;
const MIN_INCLINE_CHANGE = 0.5;

export const routeKey = (r: GpxRoute) => `${r.name}|${Math.round(r.total)}`;

/**
 * All of the app's behaviour, framework-free: Bluetooth devices, route
 * following, incline control and the run session. React subscribes via
 * useSyncExternalStore. Nothing here touches browser APIs until a method is
 * called from the client.
 */
export class Inclinist {
  private treadmill: Treadmill;
  private watchDev: Watch;

  private settings: Settings = { ...DEFAULT_SETTINGS };
  private status = "";
  private logText = "";

  private route: GpxRoute | null = null;
  private routeError: string | null = null;
  /** the loaded route's id in the route library, and its key for the resume spot */
  private libraryId: string | null = null;
  private spotKey = "";
  private stored: StoredRoute | null = null;
  private following = false;
  private routeDist = 0;
  private trackers = freshTrackers();
  private lastSource: Source | null = null;
  private lastSentIncline: number | null = null;
  private lastSentAt = 0;
  /** an incline write is on its way, and the newest one asked for meanwhile */
  private inclineWriting = false;
  private queuedIncline: number | null = null;
  private targetIncline: number | null = null;
  private currentGrade: number | null = null;
  private inclineAuto = true;
  private manualIncline: number | null = null;

  // run session
  private session: {
    state: SessionState;
    startDist: number;
    startedAt: number;
    activeMs: number;
    resumedAt: number | null;
    samples: Sample[];
    kcalStart: number | null;
    /** metres each device counted while running, to compare sources */
    counted: Record<Source, number>;
    hrSum: number;
    hrN: number;
    hrMax: number;
    debug: boolean;
  } | null = null;
  private savedSpot: number | null = null;
  private boss: BossState | null = null;
  private bossLoading: string | null = null;
  private bossError: string | null = null;
  private packLoading: string | null = null;

  private listeners = new Set<() => void>();
  private snapshot: Snapshot;
  private timer: ReturnType<typeof setInterval> | null = null;
  private restored = false;

  // debug simulator (?debug=1)
  private debugOn = false;
  private sim: SimState = { speedKmh: 10, rate: 1 };
  private simTimer: ReturnType<typeof setInterval> | null = null;
  private simLast = 0;

  constructor() {
    this.treadmill = new Treadmill({
      onRecord: (d) => {
        this.advance("treadmill", d.distanceM, d.speedKmh);
        this.emit();
      },
      onDisconnect: () => {
        this.status = "Treadmill disconnected";
        if (this.activeSource() === "treadmill" && this.following && !this.session?.debug)
          this.pauseRun(false, "Treadmill disconnected. Run paused.");
        this.emit();
      },
      onStatus: this.setStatus,
      log: this.log,
    });
    this.watchDev = new Watch({
      onSample: (w) => {
        this.advance("watch", w.distanceM, w.speedKmh);
        this.emit();
      },
      onDisconnect: () => {
        this.status =
          "Watch disconnected" +
          (this.settings.source === "auto" && this.treadmill.connected ? " – using treadmill distance" : "");
        if (this.activeSource() === "watch" && this.following && !this.session?.debug) this.pauseRun(false, "Watch disconnected. Run paused.");
        this.emit();
      },
      onStatus: this.setStatus,
      log: this.log,
    });
    this.snapshot = this.buildSnapshot();
  }

  // ---------- store plumbing ----------
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  getSnapshot = () => this.snapshot;

  private emit() {
    this.snapshot = this.buildSnapshot();
    for (const fn of this.listeners) fn();
  }

  private buildSnapshot(): Snapshot {
    const src = this.activeSource();
    const watch = this.watchDev.data;
    const tm = this.treadmill.data;
    return {
      status: this.status,
      log: this.logText,
      settings: this.settings,
      treadmillConnected: this.treadmill.connected,
      treadmillCanControl: this.treadmill.canControl,
      treadmill: tm,
      incRange: this.treadmill.incRange,
      watchConnected: this.watchDev.connected,
      watch,
      activeSource: src,
      route: this.route,
      routeError: this.routeError,
      following: this.following,
      routeDist: this.routeDist,
      targetIncline: this.targetIncline,
      currentGrade: this.currentGrade,
      inclineAuto: this.inclineAuto,
      speedKmh: this.liveSpeed(),
      heartRate: this.heartRate(),
      session: this.sessionView(),
      savedSpot: this.savedSpot,
      libraryId: this.libraryId,
      boss: this.boss,
      bossLoading: this.bossLoading,
      bossError: this.bossError,
      packLoading: this.packLoading,
      sim: this.debugOn ? this.sim : null,
    };
  }

  private sessionView(): Session | null {
    const s = this.session;
    if (!s) return null;
    const kcalNow = this.treadmill.data.kcal;
    return {
      state: s.state,
      startDist: s.startDist,
      startedAt: s.startedAt,
      elapsedS: Math.floor(this.activeMs() / 1000),
      samples: s.samples,
      climbedM: this.route ? ascentBetween(this.route, s.startDist, this.routeDist) : 0,
      kcal: s.kcalStart !== null && kcalNow !== undefined ? Math.max(0, kcalNow - s.kcalStart) : null,
      hrAvg: s.hrN ? Math.round(s.hrSum / s.hrN) : null,
      hrMax: s.hrN ? s.hrMax : null,
      treadmillM: this.treadmill.connected ? s.counted.treadmill : undefined,
      watchM: this.watchDev.connected ? s.counted.watch : undefined,
      debug: s.debug,
    };
  }

  /** Start the once-a-second loop and restore the last route. Call from an effect (client only). */
  start() {
    if (!this.restored) {
      this.restored = true;
      this.debugOn = readDebugFlag();
      const saved = loadStoredSettings<Settings>();
      if (saved) {
        // maxHr: replaced by zones; ahead, watchCal: settings that were removed
        const { maxHr: _old, ahead: _ahead, watchCal: _cal, ...rest } = saved as Partial<Settings> & {
          maxHr?: unknown;
          ahead?: unknown;
          watchCal?: unknown;
        };
        this.settings = { ...this.settings, ...rest, hrZones: parseZones(rest.hrZones) };
      }
      const r = loadStoredRoute();
      // adds a route from before the library (or fresh from the builder) to it
      if (r) this.useGpx(r.text, r.fileName, false, r.source ?? "upload", r.name, r.saved);
      const def = r?.bossId ? bossById(r.bossId) : null;
      if (def && this.route) this.enterBoss(def);
      this.emit();
    }
    if (!this.timer) this.timer = setInterval(() => void this.tick(), 1000);
    if (!this.simTimer) {
      this.simLast = performance.now();
      this.simTimer = setInterval(() => this.simStep(), 200);
    }
  }
  stop() {
    if (this.timer) clearInterval(this.timer);
    if (this.simTimer) clearInterval(this.simTimer);
    this.timer = null;
    this.simTimer = null;
  }

  // ---------- helpers ----------
  private setStatus = (s: string) => {
    this.status = s;
    this.emit();
  };
  private log = (msg: string) => {
    this.logText = new Date().toLocaleTimeString() + "  " + msg + "\n" + this.logText.slice(0, 4000);
    this.emit();
  };
  /** live speed from the position source, km/h */
  private liveSpeed(): number | undefined {
    if (this.session?.debug) return this.session.state === "running" ? this.sim.speedKmh : 0;
    const watch = this.watchDev.data;
    return this.activeSource() === "watch" && watch.speedKmh !== undefined
      ? watch.speedKmh
      : this.treadmill.data.speedKmh;
  }

  private heartRate() {
    return this.treadmill.data.heartRate || this.watchDev.data.heartRate || undefined;
  }

  private activeMs() {
    const s = this.session;
    if (!s) return 0;
    return s.activeMs + (s.resumedAt !== null ? Date.now() - s.resumedAt : 0);
  }

  /** which device decides your position on the route */
  private activeSource(): Source {
    const v = this.settings.source;
    return v === "auto" ? (this.watchDev.connected ? "watch" : "treadmill") : v;
  }

  private inclineLimits() {
    const range = this.treadmill.incRange;
    return {
      range,
      maxI: Math.min(Number(this.settings.maxInc), range.max),
      minI: Math.max(Number(this.settings.minInc), range.min),
    };
  }

  // ---------- actions ----------
  connectTreadmill = async () => {
    const bt = getBluetooth();
    if (!bt) return this.setStatus(NO_BLUETOOTH_MSG);
    try {
      await this.treadmill.connect(bt);
      this.status = "Connected to " + this.treadmill.name + (this.treadmill.canControl ? "" : " (read-only)");
    } catch (err) {
      this.status = "Error: " + errorMessage(err);
    }
    this.emit();
  };

  disconnectTreadmill = () => this.treadmill.disconnect();

  /** Connect the watch, or disconnect it if it's already connected. */
  toggleWatch = async () => {
    if (this.watchDev.connected) return this.watchDev.disconnect();
    const bt = getBluetooth();
    if (!bt) return this.setStatus(NO_BLUETOOTH_MSG);
    try {
      await this.watchDev.connect(bt);
      this.status = (this.watchDev.name || "Watch") + " connected";
    } catch (err) {
      this.status = "Watch error: " + errorMessage(err);
    }
    this.emit();
  };

  updateSettings = (patch: Partial<Settings>) => {
    this.settings = { ...this.settings, ...patch };
    storeSettings(this.settings);
    // a new incline scale mid-run: let the next tick send the rescaled incline right away
    if (patch.scale !== undefined && this.inclineAuto) {
      this.lastSentIncline = null;
      this.lastSentAt = 0;
    }
    // switching source mid-run: the new source continues from the current position
    if (patch.source !== undefined) {
      this.trackers = freshTrackers();
      this.lastSource = this.activeSource();
    }
    this.emit();
  };

  loadGpx = async (file: File) => {
    let text: string;
    try {
      text = await file.text();
    } catch (err) {
      this.routeError = "GPX error: " + errorMessage(err);
      return this.emit();
    }
    this.useGpx(text, file.name, true, "upload");
    this.emit();
  };

  /** Load a route from the library. */
  loadFromLibrary = async (r: LibraryRoute) => {
    let text: string | undefined;
    try {
      text = await loadGpxText(r.id);
    } catch (err) {
      this.log("Library error: " + errorMessage(err));
    }
    if (!text) {
      this.routeError = `Couldn't read "${r.name}" from the route library.`;
      return this.emit();
    }
    this.useGpx(text, r.fileName, true, r.source, r.name);
    this.emit();
  };

  /**
   * Load a leg (or the full course) of a route pack. The library's copy is
   * used when it's there, so a renamed leg keeps its name.
   */
  loadPackRoute = async (pack: RoutePack, r: PackRoute, name: string) => {
    if (this.session && (this.session.state === "running" || this.session.state === "paused")) return;
    this.packLoading = r.file;
    this.routeError = null;
    this.emit();
    let text: string | undefined;
    let libName: string | undefined;
    try {
      const kept = (await listRoutes().catch(() => [])).find((x) => x.id === r.id);
      if (kept) {
        text = await loadGpxText(kept.id);
        libName = kept.name;
      }
      text ??= await fetchPackGpx(pack, r);
    } catch (err) {
      if (this.packLoading !== r.file) return;
      this.packLoading = null;
      this.routeError = errorMessage(err);
      return this.emit();
    }
    if (this.packLoading !== r.file) return; // something else was picked meanwhile
    this.packLoading = null;
    this.useGpx(text, r.file, true, "pack", libName ?? name);
    this.emit();
  };

  /** Rename a library route; the loaded route follows if it's the same one. */
  renameLibraryRoute = async (id: string, name: string) => {
    const r = await renameRoute(id, name).catch((err) => this.log("Library error: " + errorMessage(err)));
    if (r) this.applyLibraryName(r);
  };

  private applyLibraryName(r: LibraryRoute) {
    if (!this.route || this.libraryId !== r.id || this.route.name === r.name) return;
    this.route = { ...this.route, name: r.name };
    if (this.stored) {
      this.stored.name = r.name;
      storeRoute(this.stored);
    }
    this.emit();
  }

  /**
   * Parse and load a GPX, and add it to the route library (or mark it used).
   * `name` is the library's name for it, when it was renamed there.
   */
  private useGpx(text: string, fileName: string, store: boolean, source: RouteSource, name?: string, saved = false) {
    this.boss = null;
    this.bossError = null;
    let parsed: GpxRoute;
    try {
      parsed = parseGpx(text, fileName);
    } catch (err) {
      this.routeError = "GPX error: " + errorMessage(err);
      this.route = null;
      this.savedSpot = null;
      this.libraryId = null;
      return;
    }
    this.spotKey = routeKey(parsed); // from the file's own name, so renaming keeps the resume spot
    this.route = name ? { ...parsed, name } : parsed;
    this.routeError = null;
    this.routeDist = 0;
    this.savedSpot = loadSpot(this.spotKey);
    this.libraryId = routeId(text);
    const stored: StoredRoute = (this.stored = { fileName, text, source, name, saved });
    if (store) storeRoute(stored);
    if (saved) return;
    saveRoute(text, parsed, source).then(
      (r) => {
        if (this.stored !== stored) return; // another route was loaded meanwhile
        stored.saved = true;
        storeRoute(stored);
        this.applyLibraryName(r);
      },
      (err) => this.log("Couldn't save the route to the library: " + errorMessage(err)),
    );
  }

  /** Add this run to the route's stats in the library. */
  private recordToLibrary(finished: boolean) {
    const s = this.session;
    if (!s || !this.libraryId || this.boss) return;
    const splits: number[] = [];
    if (s.startDist < 1) {
      for (const p of s.samples) while (p.d >= (splits.length + 1) * 1000) splits.push(p.t);
    }
    recordRun(this.libraryId, {
      at: s.startedAt,
      startM: Math.round(s.startDist),
      endM: Math.round(this.routeDist),
      elapsedS: Math.round(s.activeMs / 1000),
      finished,
      splits,
    }).catch((err) => this.log("Couldn't save the run to the library: " + errorMessage(err)));
  }

  /** Start following the route, from the start or from `fromM` metres in. */
  startRun = async (fromM = 0) => {
    if (!this.route) return;
    const debug = this.debugOn;
    const src = this.activeSource();
    if (!debug && src === "watch" && !this.watchDev.connected)
      return this.setStatus('Connect your watch first, or set "Position from" to Treadmill.');
    if (!debug && src === "treadmill" && !this.treadmill.connected)
      return this.setStatus("Connect the treadmill or your watch first.");
    if (this.treadmill.canControl && !(await this.treadmill.requestControl()))
      return this.setStatus("Treadmill refused control. Is another app connected?");
    this.following = true;
    this.routeDist = Math.min(Math.max(fromM, 0), this.route.total - 1);
    this.lastSentIncline = null;
    this.lastSentAt = 0;
    this.inclineAuto = true;
    this.manualIncline = null;
    this.trackers = freshTrackers();
    this.session = {
      state: "running",
      startDist: this.routeDist,
      startedAt: Date.now(),
      activeMs: 0,
      resumedAt: Date.now(),
      samples: [],
      kcalStart: this.treadmill.data.kcal ?? null,
      counted: { treadmill: 0, watch: 0 },
      hrSum: 0,
      hrN: 0,
      hrMax: 0,
      debug,
    };
    this.simLast = performance.now();
    this.recordSample(); // the start point, so the activity's track begins where you did
    this.setStatus(debug ? "Debug run – simulated distance" : "Following route – start the belt and run!");
  };

  /** Pause or resume a running session. */
  togglePause = async () => {
    const s = this.session;
    if (!s) return;
    if (s.state === "running") return this.pauseRun(true, "Paused");
    if (s.state !== "paused") return;
    const src = this.activeSource();
    if (!s.debug && src === "watch" && !this.watchDev.connected) return this.setStatus("Reconnect your watch to resume.");
    if (!s.debug && src === "treadmill" && !this.treadmill.connected)
      return this.setStatus("Reconnect the treadmill to resume.");
    s.state = "running";
    s.resumedAt = Date.now();
    this.simLast = performance.now();
    this.following = true;
    this.trackers = freshTrackers(); // continue from the current spot
    this.lastSentIncline = null;
    this.status = "Following route";
    this.emit();
    if (this.treadmill.canControl) {
      try {
        await this.treadmill.resume();
      } catch (e) {
        this.log("Resume error: " + errorMessage(e));
      }
    }
  };

  private pauseRun(sendToBelt: boolean, msg: string) {
    const s = this.session;
    if (!s || s.state !== "running") return;
    s.activeMs = this.activeMs();
    s.resumedAt = null;
    s.state = "paused";
    this.following = false;
    this.status = msg;
    this.emit();
    if (sendToBelt && this.treadmill.canControl)
      this.treadmill.pause().catch((e) => this.log("Pause error: " + errorMessage(e)));
  }

  /** End the run before the finish. The spot is saved so it can be resumed later. */
  endRun = () => {
    const s = this.session;
    if (!s || !this.route || (s.state !== "running" && s.state !== "paused")) return;
    if (s.state === "running") this.recordSample(); // the spot where you stopped
    s.activeMs = this.activeMs();
    s.resumedAt = null;
    s.state = "stopped";
    this.following = false;
    this.targetIncline = null;
    if (this.boss) {
      this.saveBossCheckpoint();
    } else if (!s.debug) {
      this.savedSpot = this.routeDist;
      storeSpot(this.spotKey, this.routeDist);
      this.recordToLibrary(false);
    }
    this.setStatus("Run ended." + this.stopNote());
    void this.stopTreadmill();
  };

  /** Leave the summary and go back to planning. */
  closeSummary = () => {
    this.session = null;
    if (this.boss) this.boss = { ...this.boss, result: null };
    this.routeDist = 0;
    this.status = "";
    this.emit();
  };

  /** Nudge the incline by hand; route following pauses until auto is back on. */
  nudgeIncline = (delta: number) => {
    const { range, minI, maxI } = this.inclineLimits();
    const base = this.manualIncline ?? this.targetIncline ?? this.treadmill.data.inclinePct ?? 0;
    let t = Math.min(Math.max(base + delta, minI), maxI);
    t = Math.round(t / range.step) * range.step;
    this.inclineAuto = false;
    this.manualIncline = t;
    this.targetIncline = t;
    this.lastSentAt = 0; // send now
    this.emit();
    void this.sendIncline(t, true);
  };

  setInclineAuto = () => {
    this.inclineAuto = true;
    this.manualIncline = null;
    this.lastSentIncline = null;
    this.lastSentAt = 0;
    this.emit();
  };

  // ---------- boss climbs ----------

  /** Fetch (or read the kept copy of) a boss climb and load it, ready to fight. */
  loadBoss = async (def: BossDef) => {
    if (this.session && (this.session.state === "running" || this.session.state === "paused")) return;
    if (this.bossLoading === def.id) return; // already on its way
    this.bossLoading = def.id;
    this.bossError = null;
    this.emit();
    let gpx: string;
    try {
      gpx = await loadBossGpx(def);
    } catch (err) {
      if (this.bossLoading !== def.id) return; // another climb was picked meanwhile
      this.bossLoading = null;
      this.bossError = errorMessage(err);
      return this.emit();
    }
    if (this.bossLoading !== def.id) return; // another climb was picked meanwhile
    this.bossLoading = null;
    // `saved`: boss climbs stay out of the route library
    this.useGpx(gpx, `${def.id}.gpx`, false, "upload", `${def.name}`, true);
    if (!this.route) return this.emit();
    this.enterBoss(def);
    if (this.stored) {
      this.stored.bossId = def.id;
      storeRoute(this.stored);
    }
    this.emit();
  };

  /** Leave the boss climb and go back to an empty setup. */
  leaveBoss = () => {
    if (!this.boss) return;
    this.boss = null;
    this.route = null;
    this.stored = null;
    this.libraryId = null;
    this.savedSpot = null;
    storeRoute(null);
    this.emit();
  };

  dismissBossError = () => {
    this.bossError = null;
    this.emit();
  };

  private enterBoss(def: BossDef) {
    const route = this.route!;
    this.savedSpot = null; // bosses resume from checkpoints instead
    const boss: BossState = (this.boss = {
      def,
      plan: planBoss(def, route),
      record: emptyRecord(def.id),
      carriedS: 0,
      fromCheckpoint: false,
      result: null,
    });
    getBossRecord(def.id).then(
      (record) => {
        if (this.boss !== boss) return;
        this.boss = { ...boss, record };
        this.emit();
      },
      (err) => this.log("Couldn't read boss progress: " + errorMessage(err)),
    );
  }

  /** Start the fight from the bottom, or from the saved checkpoint. */
  startBossRun = async (fromCheckpoint: boolean) => {
    const b = this.boss;
    if (!b) return;
    const cp = fromCheckpoint ? b.record.checkpoint : null;
    this.boss = { ...b, carriedS: cp?.s ?? 0, fromCheckpoint: !!cp, result: null };
    await this.startRun(cp?.m ?? 0);
  };

  /** Boss time so far: this run plus the time carried over from a checkpoint. */
  private bossTime() {
    return (this.boss?.carriedS ?? 0) + this.activeMs() / 1000;
  }

  private saveBossCheckpoint() {
    const b = this.boss;
    const s = this.session;
    if (!b || !s) return;
    // the last checkpoint passed in this run; an earlier saved one further up stays
    const passed = b.plan.landmarks.filter((l) => l.checkpoint && l.d >= s.startDist && l.d <= this.routeDist).pop();
    let cp = b.record.checkpoint;
    if (passed && (!cp || passed.d >= cp.m)) {
      const at = s.samples.find((p) => p.d >= passed.d);
      cp = { name: passed.name, m: passed.d, s: Math.round(b.carriedS + (at ? at.t : s.activeMs / 1000)) };
    }
    this.boss = { ...b, result: { kind: "stopped", checkpoint: cp } };
    if (cp && cp !== b.record.checkpoint && !s.debug) {
      const id = b.def.id;
      saveCheckpoint(id, cp).then(
        (record) => {
          if (this.boss?.def.id === id) (this.boss = { ...this.boss, record }), this.emit();
        },
        (err) => this.log("Couldn't save the checkpoint: " + errorMessage(err)),
      );
    }
  }

  private recordBossWin() {
    const b = this.boss;
    const s = this.session;
    if (!b || !s) return;
    const timeS = Math.round(this.bossTime());
    const rank = rankFor(timeS, b.plan);
    const prevBestS = bestAttempt(b.record)?.timeS ?? null;
    this.boss = { ...b, result: { kind: "defeated", timeS, rank, prevBestS } };
    if (s.debug) return; // debug runs don't count
    const id = b.def.id;
    addAttempt(id, { at: s.startedAt, timeS, rank, fromCheckpoint: b.fromCheckpoint }).then(
      (record) => {
        if (this.boss?.def.id === id) (this.boss = { ...this.boss, record }), this.emit();
      },
      (err) => this.log("Couldn't save the boss result: " + errorMessage(err)),
    );
  }

  // ---------- debug simulator ----------

  /** Turn debug mode on or off; it's kept for the next visit too. */
  setDebug = (on: boolean) => {
    this.debugOn = on;
    storeDebug(on);
    this.emit();
  };

  setSim = (patch: Partial<SimState>) => {
    this.sim = { ...this.sim, ...patch };
    this.emit();
  };

  /** Debug runs only: move to `m` metres along the route (the finish ends the run). */
  debugSeek = (m: number) => {
    if (!this.route || !this.session?.debug) return;
    if (this.session.state !== "running" && this.session.state !== "paused") return;
    this.routeDist = Math.max(0, Math.min(m, this.route.total));
    this.lastSentAt = 0; // let the incline follow right away
    if (this.routeDist >= this.route.total) {
      if (this.session.state === "running") void this.finishRoute();
      else this.routeDist = this.route.total - 1;
    } else {
      this.currentGrade = gradeAt(this.route, this.routeDist);
      if (this.session.state === "running") this.recordSample();
    }
    this.emit();
  };

  debugJump = (m: number) => this.debugSeek(this.routeDist + m);

  /** Every 200 ms: move a running debug run along at the simulated speed and rate. */
  private simStep() {
    const now = performance.now();
    const dtMs = Math.min(now - this.simLast, 1000);
    this.simLast = now;
    const s = this.session;
    if (!s?.debug || s.state !== "running" || !this.following || !this.route) return;
    s.activeMs += dtMs * (this.sim.rate - 1); // simulated time on top of real time
    this.routeDist += (this.sim.speedKmh / 3.6) * (dtMs / 1000) * this.sim.rate;
    if (this.routeDist >= this.route.total) void this.finishRoute();
    this.emit();
  }

  // ---------- route following ----------
  private async finishRoute() {
    if (!this.route || !this.session) return;
    this.following = false;
    this.routeDist = this.route.total;
    this.session.activeMs = this.activeMs();
    this.session.resumedAt = null;
    this.session.state = "finished";
    this.recordSample();
    if (this.boss) {
      this.recordBossWin();
    } else if (!this.session.debug) {
      this.savedSpot = null;
      clearSpot();
      this.recordToLibrary(true);
    }
    this.setStatus((this.boss ? "Boss defeated!" : "Route finished!") + this.stopNote());
    await this.stopTreadmill();
    this.emit();
  }

  private stopNote() {
    return this.treadmill.canControl ? " Incline back to 0%, stopping the belt." : "";
  }

  /** The run is over: bring the incline back to 0% and stop the belt. Does nothing without control (read-only, no treadmill). */
  private async stopTreadmill() {
    if (!this.treadmill.canControl) return;
    try {
      await this.treadmill.setIncline(Math.max(0, this.treadmill.incRange.min));
    } catch (e) {
      this.log("Incline reset error: " + errorMessage(e));
    }
    try {
      await this.treadmill.stop();
    } catch (e) {
      this.log("Stop error: " + errorMessage(e));
    }
  }

  /** Move along the route using the selected source. */
  private advance(src: Source, distM: number | undefined, speedKmh: number | undefined) {
    const now = performance.now();
    const active = this.activeSource();
    if (active !== this.lastSource) {
      // switched source: continue from the current spot
      this.trackers = freshTrackers();
      this.lastSource = active;
    }
    const t = this.trackers[src];
    const dtS = t.lastTick ? (now - t.lastTick) / 1000 : 0;
    const moving = this.following && this.route && active === src && !this.session?.debug;
    const counting = this.session?.state === "running" && !this.session.debug;
    if (distM !== undefined) {
      // count the steps between readings, so a counter that restarts at 0 doesn't send you back
      const d = distM;
      const step = counterStep(t.lastDist, d, dtS, speedKmh);
      if (step.kind === "restart" || step.kind === "jump")
        this.log(
          `${src === "treadmill" ? "Treadmill" : "Watch"} distance ${d < t.lastDist! ? "went back" : "jumped"} ` +
            `from ${Math.round(t.lastDist!)} to ${Math.round(d)} m – counted ${Math.round(step.m)} m`,
        );
      t.lastDist = d;
      if (moving) this.routeDist += step.m;
      if (counting) this.session!.counted[src] += step.m;
    } else if (t.lastTick && speedKmh) {
      // no distance from this device: integrate speed
      const m = (speedKmh / 3.6) * Math.min(dtS, 5);
      if (moving) this.routeDist += m;
      if (counting) this.session!.counted[src] += m;
    }
    if (moving && this.routeDist >= this.route!.total) void this.finishRoute();
    t.lastTick = now;
  }

  private recordSample() {
    const s = this.session;
    if (!s) return;
    const hr = this.heartRate();
    const speed = this.liveSpeed();
    const cad = this.watchDev.connected ? this.watchDev.data.cadence || undefined : undefined;
    s.samples.push({ d: this.routeDist, t: Math.floor(this.activeMs() / 1000), at: Date.now(), hr, speed, cad });
    if (hr) {
      s.hrSum += hr;
      s.hrN++;
      s.hrMax = Math.max(s.hrMax, hr);
    }
  }

  /** Every second while running: record a sample, work out the incline and send it if it changed enough. */
  private async tick() {
    if (!this.following || !this.route || this.session?.state !== "running") return;
    this.recordSample();
    const grade = gradeAt(this.route, this.routeDist);
    this.currentGrade = grade;
    if (this.inclineAuto) {
      const s = this.settings;
      const { range, minI, maxI } = this.inclineLimits();
      const scale = scaleFactor(s);
      let t = grade * scale; // the route right where you are
      t = Math.min(Math.max(t, minI), maxI);
      t = Math.round(t / range.step) * range.step;
      this.targetIncline = t;
      await this.sendIncline(t, false);
    }
    this.emit();
  }

  private async sendIncline(t: number, force: boolean) {
    if (!this.treadmill.canControl) return;
    const range = this.treadmill.incRange;
    const now = Date.now();
    const changed =
      force ||
      this.lastSentIncline === null ||
      Math.abs(t - this.lastSentIncline) >= Math.max(range.step, MIN_INCLINE_CHANGE);
    if (changed && now - this.lastSentAt > MIN_SEND_INTERVAL_MS) {
      this.lastSentAt = now;
      // one incline write at a time: presses made while one is on its way collapse into the latest
      this.queuedIncline = t;
      if (this.inclineWriting) return;
      this.inclineWriting = true;
      try {
        while (this.queuedIncline !== null) {
          const next = this.queuedIncline;
          this.queuedIncline = null;
          try {
            if (await this.treadmill.setIncline(next)) this.lastSentIncline = next;
          } catch (e) {
            this.log("Write error: " + errorMessage(e));
          }
        }
      } finally {
        this.inclineWriting = false;
      }
    }
  }
}

/** Debug mode from the address bar (?debug=1 turns it on, ?debug=0 off), else the stored choice. */
function readDebugFlag(): boolean {
  try {
    const q = new URLSearchParams(globalThis.location?.search ?? "").get("debug");
    if (q !== null) {
      const on = q !== "0" && q !== "false";
      storeDebug(on);
      return on;
    }
  } catch {
    /* no location: pre-rendering */
  }
  return loadDebug();
}
