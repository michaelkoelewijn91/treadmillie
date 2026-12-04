import { NO_BLUETOOTH_MSG, errorMessage, getBluetooth } from "./bluetooth";
import { toCsv, downloadCsv, type CsvRow } from "./csv";
import { num } from "./format";
import type { InclineRange, TreadmillData } from "./ftms";
import { describeRoute, gradeAt, parseGpx, type GpxRoute } from "./gpx";
import { Treadmill } from "./treadmill";
import { Watch, type WatchData } from "./watch";

export type Source = "treadmill" | "watch";
export type SourceSetting = "auto" | Source;

/** Raw input values (strings, like the form fields hold them). */
export interface Settings {
  source: SourceSetting;
  watchCal: string;
  scale: string;
  maxInc: string;
  minInc: string;
  ahead: string;
}

export const DEFAULT_SETTINGS: Settings = {
  source: "auto", // watch if connected
  watchCal: "100",
  scale: "100",
  maxInc: "40",
  minInc: "-3",
  ahead: "15",
};

export interface Snapshot {
  status: string;
  routeInfo: string;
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
  following: boolean;
  /** metres covered on the route */
  routeDist: number;
  targetIncline: number | null;
  currentGrade: number | null;
  hasCsv: boolean;
}

interface Tracker {
  startDist: number | null;
  lastTick: number | null;
}
const freshTrackers = (): Record<Source, Tracker> => ({
  treadmill: { startDist: null, lastTick: null },
  watch: { startDist: null, lastTick: null },
});

const MIN_SEND_INTERVAL_MS = 3000; // don't spam the incline motor
const MIN_INCLINE_CHANGE = 0.5;

/**
 * All of the app's behaviour, framework-free: Bluetooth devices, route
 * following and incline control. React subscribes via useSyncExternalStore.
 * Nothing here touches browser APIs until a method is called from the client.
 */
export class TrailRunner {
  private treadmill: Treadmill;
  private watchDev: Watch;

  private settings: Settings = { ...DEFAULT_SETTINGS };
  private status = "Not connected";
  private routeInfo = "No route loaded";
  private logText = "";

  private route: GpxRoute | null = null;
  private following = false;
  private routeDist = 0;
  private trackers = freshTrackers();
  private lastSource: Source | null = null;
  private lastSentIncline: number | null = null;
  private lastSentAt = 0;
  private targetIncline: number | null = null;
  private currentGrade: number | null = null;
  private csvLog: CsvRow[] = [];

  private listeners = new Set<() => void>();
  private snapshot: Snapshot;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor() {
    this.treadmill = new Treadmill({
      onRecord: (d) => {
        this.advance("treadmill", d.distanceM, d.speedKmh, 1);
        this.logRow();
        this.emit();
      },
      onDisconnect: () => {
        this.status = "Treadmill disconnected";
        if (this.activeSource() === "treadmill" && this.following) this.stopRoute();
        this.emit();
      },
      onStatus: this.setStatus,
      log: this.log,
    });
    this.watchDev = new Watch({
      onSample: (w) => {
        this.advance("watch", w.distanceM, w.speedKmh, this.watchCal());
        if (!this.treadmill.connected) this.logRow();
        this.emit();
      },
      onDisconnect: () => {
        this.status =
          "Watch disconnected" +
          (this.settings.source === "auto" && this.treadmill.connected ? " – using treadmill distance" : "");
        if (this.activeSource() === "watch" && this.following) this.stopRoute();
        this.emit();
      },
      onStatus: this.setStatus,
      log: this.log,
      calibration: () => this.watchCal(),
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
    return {
      status: this.status,
      routeInfo: this.routeInfo,
      log: this.logText,
      settings: this.settings,
      treadmillConnected: this.treadmill.connected,
      treadmillCanControl: this.treadmill.canControl,
      treadmill: this.treadmill.data,
      incRange: this.treadmill.incRange,
      watchConnected: this.watchDev.connected,
      watch: this.watchDev.data,
      activeSource: this.activeSource(),
      route: this.route,
      following: this.following,
      routeDist: this.routeDist,
      targetIncline: this.targetIncline,
      currentGrade: this.currentGrade,
      hasCsv: this.csvLog.length > 0,
    };
  }

  /** Start the once-a-second incline loop. Call from an effect (client only). */
  start() {
    if (!this.timer) this.timer = setInterval(() => void this.tick(), 1000);
  }
  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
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
  private watchCal = () => num(this.settings.watchCal, 100) / 100;

  /** which device decides your position on the route */
  private activeSource(): Source {
    const v = this.settings.source;
    return v === "auto" ? (this.watchDev.connected ? "watch" : "treadmill") : v;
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
      this.status = "⌚ " + (this.watchDev.name || "Watch") + " connected";
    } catch (err) {
      this.status = "Watch error: " + errorMessage(err);
    }
    this.emit();
  };

  updateSettings = (patch: Partial<Settings>) => {
    this.settings = { ...this.settings, ...patch };
    // switching source mid-run: the new source continues from the current position
    if (patch.source !== undefined) {
      this.trackers = freshTrackers();
      this.lastSource = this.activeSource();
    }
    this.emit();
  };

  loadGpx = async (file: File) => {
    try {
      this.route = parseGpx(await file.text(), file.name);
      this.routeInfo = describeRoute(this.route);
      this.routeDist = 0;
    } catch (err) {
      this.routeInfo = "GPX error: " + errorMessage(err);
      this.route = null;
    }
    this.emit();
  };

  toggleRoute = async () => {
    if (this.following) return this.stopRoute();
    const src = this.activeSource();
    if (src === "watch" && !this.watchDev.connected)
      return this.setStatus('Connect your watch first, or set "Position from" to Treadmill.');
    if (src === "treadmill" && !this.treadmill.connected)
      return this.setStatus("Connect the treadmill or your watch first.");
    if (this.treadmill.canControl && !(await this.treadmill.requestControl()))
      return this.setStatus("Treadmill refused control. Is another app connected?");
    this.following = true;
    this.routeDist = 0;
    this.lastSentIncline = null;
    this.lastSentAt = 0;
    this.trackers = freshTrackers();
    this.setStatus("Following route – start the belt and run!");
  };

  downloadCsv = () => downloadCsv(this.csvLog);
  /** for tests / debugging */
  csv = () => toCsv(this.csvLog);

  // ---------- route following ----------
  private stopRoute() {
    this.following = false;
    this.targetIncline = null;
    this.setStatus("Route stopped");
  }

  private async finishRoute() {
    if (!this.route) return;
    this.following = false;
    this.routeDist = this.route.total;
    this.setStatus("Route finished! 🎉 Incline back to 0%.");
    try {
      await this.treadmill.setIncline(Math.max(0, this.treadmill.incRange.min));
    } catch {
      /* ignore */
    }
    this.emit();
  }

  /** Move along the route using the selected source. */
  private advance(src: Source, distM: number | undefined, speedKmh: number | undefined, factor: number) {
    const now = performance.now();
    const active = this.activeSource();
    if (active !== this.lastSource) {
      // switched source: continue from the current spot
      this.trackers = freshTrackers();
      this.lastSource = active;
    }
    const t = this.trackers[src];
    if (this.following && this.route && active === src) {
      if (distM !== undefined) {
        const d = distM * factor;
        if (t.startDist === null || d < t.startDist) t.startDist = d - this.routeDist;
        this.routeDist = d - t.startDist;
      } else if (t.lastTick && speedKmh) {
        // integrate speed
        this.routeDist += ((speedKmh * factor) / 3.6) * (Math.min(now - t.lastTick, 5000) / 1000);
      }
      if (this.routeDist >= this.route.total) void this.finishRoute();
    }
    t.lastTick = now;
  }

  private logRow() {
    const w = this.watchDev.data;
    this.csvLog.push({
      time: new Date().toISOString(),
      routeDistM: this.following ? Math.round(this.routeDist) : "",
      targetIncline: this.targetIncline ?? "",
      ...this.treadmill.data,
      watchSpeedKmh: w.speedKmh ?? "",
      watchDistanceM: w.totalM !== undefined ? Math.round(w.totalM) : "",
      watchCadence: w.cadence ?? "",
      watchHR: w.heartRate ?? "",
    });
  }

  /** Every second: work out the target incline and send it if it changed enough. */
  private async tick() {
    if (!this.following || !this.route || !this.treadmill.canControl) return;
    const s = this.settings;
    const range = this.treadmill.incRange;
    const scale = num(s.scale, 100) / 100;
    const maxI = Math.min(Number(s.maxInc), range.max);
    const minI = Math.max(Number(s.minInc), range.min);
    const ahead = num(s.ahead, 0);

    this.currentGrade = gradeAt(this.route, this.routeDist);
    let t = gradeAt(this.route, this.routeDist + ahead) * scale; // look ahead: incline motors are slow
    t = Math.min(Math.max(t, minI), maxI);
    t = Math.round(t / range.step) * range.step;
    this.targetIncline = t;

    const now = Date.now();
    const changed =
      this.lastSentIncline === null || Math.abs(t - this.lastSentIncline) >= Math.max(range.step, MIN_INCLINE_CHANGE);
    if (changed && now - this.lastSentAt > MIN_SEND_INTERVAL_MS) {
      this.lastSentAt = now;
      try {
        if (await this.treadmill.setIncline(t)) this.lastSentIncline = t;
      } catch (e) {
        this.log("Write error: " + errorMessage(e));
      }
    }
    this.emit();
  }
}
