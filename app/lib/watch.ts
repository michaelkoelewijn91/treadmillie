import {
  BATTERY_LEVEL,
  BATTERY_SERVICE,
  HR_MEASUREMENT,
  HR_SERVICE,
  RSC_MEASUREMENT,
  RSC_SERVICE,
  parseHR,
  parseRSC,
  type RscData,
} from "./rsc";

export interface WatchData extends Partial<RscData> {
  heartRate?: number;
  /** battery level in %, if the watch reports it */
  battery?: number;
  /** calibrated distance covered since connecting, in metres */
  totalM?: number;
}

export interface WatchEvents {
  /** a new RSC measurement arrived; `data` already has `totalM` updated */
  onSample: (data: WatchData) => void;
  onDisconnect: () => void;
  onStatus: (msg: string) => void;
  log: (msg: string) => void;
  /** calibration factor, e.g. 1.0 for 100 % */
  calibration: () => number;
}

const valueOf = (e: Event) => (e.target as BluetoothRemoteGATTCharacteristic).value!;

/** Garmin watch (Virtual Run) or any RSC foot pod, plus optional heart rate. */
export class Watch {
  data: WatchData = {};

  private device: BluetoothDevice | null = null;
  private distStart: number | null = null;
  private lastTick: number | null = null;

  constructor(private events: WatchEvents) {}

  get connected() {
    return !!this.device?.gatt?.connected;
  }
  get name() {
    return this.device?.name || "";
  }

  async connect(bt: Bluetooth): Promise<void> {
    const { onStatus, log } = this.events;
    onStatus('Start "Virtual Run" on your watch, then choose it in the list…');
    const device = await bt.requestDevice({ filters: [{ services: [RSC_SERVICE] }], optionalServices: [HR_SERVICE, BATTERY_SERVICE] });
    if (this.device && this.device !== device)
      this.device.removeEventListener("gattserverdisconnected", this.handleDisconnect);
    this.device = device;
    device.addEventListener("gattserverdisconnected", this.handleDisconnect);
    const server = await device.gatt!.connect();

    const rsc = await (await server.getPrimaryService(RSC_SERVICE)).getCharacteristic(RSC_MEASUREMENT);
    rsc.addEventListener("characteristicvaluechanged", this.handleRsc);
    await rsc.startNotifications();

    try {
      const hr = await (await server.getPrimaryService(HR_SERVICE)).getCharacteristic(HR_MEASUREMENT);
      hr.addEventListener("characteristicvaluechanged", this.handleHr);
      await hr.startNotifications();
    } catch {
      log("Watch: no heart rate service");
    }
    try {
      const bat = await (await server.getPrimaryService(BATTERY_SERVICE)).getCharacteristic(BATTERY_LEVEL);
      this.data = { ...this.data, battery: (await bat.readValue()).getUint8(0) };
      bat.addEventListener("characteristicvaluechanged", this.handleBattery);
      await bat.startNotifications().catch(() => {}); // notify is optional for battery level
    } catch {
      log("Watch: no battery service");
    }
    log("Watch connected: " + (device.name || "unknown"));
  }

  disconnect() {
    if (this.device?.gatt?.connected) this.device.gatt.disconnect();
  }

  private handleRsc = (e: Event) => {
    const d: WatchData = { ...this.data, ...parseRSC(valueOf(e)) };
    const cal = this.events.calibration();
    // the watch's own total distance (from the sensor if it sends it, otherwise from speed)
    const now = performance.now();
    if (d.distanceM !== undefined) {
      if (this.distStart === null || d.distanceM < this.distStart)
        this.distStart = d.distanceM - (d.totalM || 0) / cal;
      d.totalM = (d.distanceM - this.distStart) * cal;
    } else if (this.lastTick && d.speedKmh) {
      d.totalM = (d.totalM || 0) + ((d.speedKmh * cal) / 3.6) * (Math.min(now - this.lastTick, 5000) / 1000);
    }
    this.lastTick = now;
    this.data = d;
    this.events.onSample(d);
  };

  private handleHr = (e: Event) => {
    this.data = { ...this.data, heartRate: parseHR(valueOf(e)) };
  };

  private handleBattery = (e: Event) => {
    this.data = { ...this.data, battery: valueOf(e).getUint8(0) };
  };

  private handleDisconnect = () => {
    this.data = {};
    this.distStart = null;
    this.lastTick = null;
    this.events.onDisconnect();
  };
}
