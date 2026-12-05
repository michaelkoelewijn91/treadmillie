import {
  CONTROL_POINT,
  DEFAULT_INCLINE_RANGE,
  FTMS_SERVICE,
  INCLINE_RANGE,
  MACHINE_STATUS,
  OP_REQUEST_CONTROL,
  OP_RESPONSE,
  OP_START_RESUME,
  OP_STOP_PAUSE,
  STOP_PAUSE_PAUSE,
  STOP_PAUSE_STOP,
  RESULT_NOT_PERMITTED,
  RESULT_OK,
  RESULT_TIMEOUT,
  TREADMILL_DATA,
  parseInclineRange,
  parseTreadmillData,
  resultText,
  setInclineCommand,
  type ControlResult,
  type InclineRange,
  type TreadmillData,
} from "./ftms";

export interface TreadmillEvents {
  /** a complete Treadmill Data record arrived (split packets already merged) */
  onRecord: (data: TreadmillData) => void;
  onDisconnect: () => void;
  onStatus: (msg: string) => void;
  log: (msg: string) => void;
}

const valueOf = (e: Event) => (e.target as BluetoothRemoteGATTCharacteristic).value!;

/** FTMS treadmill connection: live data in, incline commands out. */
export class Treadmill {
  data: TreadmillData = {};
  incRange: InclineRange = { ...DEFAULT_INCLINE_RANGE };

  private device: BluetoothDevice | null = null;
  private cp: BluetoothRemoteGATTCharacteristic | null = null;
  private cpPending: { op: number; resolve: (r: ControlResult) => void } | null = null;
  private cpQueue: Promise<unknown> = Promise.resolve();
  private rawLogged = 0;
  private rawLoggedAt = 0;

  constructor(private events: TreadmillEvents) {}

  get connected() {
    return !!this.device?.gatt?.connected;
  }
  /** connected and exposing a control point, i.e. incline can be set */
  get canControl() {
    return !!this.cp;
  }
  get name() {
    return this.device?.name || "treadmill";
  }

  async connect(bt: Bluetooth): Promise<void> {
    const { onStatus, log } = this.events;
    onStatus("Choose your treadmill…");
    const device = await bt.requestDevice({ filters: [{ services: [FTMS_SERVICE] }] });
    this.forget(device);
    this.device = device;
    this.data = {}; // nothing left over from an earlier connection
    this.rawLogged = 0;
    device.addEventListener("gattserverdisconnected", this.handleDisconnect);
    onStatus("Connecting…");
    const server = await device.gatt!.connect();
    const svc = await server.getPrimaryService(FTMS_SERVICE);

    const data = await svc.getCharacteristic(TREADMILL_DATA);
    data.addEventListener("characteristicvaluechanged", this.handleData);
    await data.startNotifications();

    try {
      this.incRange = parseInclineRange(await (await svc.getCharacteristic(INCLINE_RANGE)).readValue());
      log(`Incline range ${this.incRange.min}% … ${this.incRange.max}% step ${this.incRange.step}%`);
    } catch {
      log("Incline range not reported, assuming -3…40%");
    }

    try {
      const st = await svc.getCharacteristic(MACHINE_STATUS);
      st.addEventListener("characteristicvaluechanged", this.handleStatus);
      await st.startNotifications();
    } catch {
      /* optional */
    }

    try {
      const cp = await svc.getCharacteristic(CONTROL_POINT);
      cp.addEventListener("characteristicvaluechanged", this.handleControlResponse);
      await cp.startNotifications(); // enables indications – required before writing
      this.cp = cp;
    } catch {
      this.cp = null;
      log("No control point: incline control unavailable");
    }
  }

  disconnect() {
    if (this.device?.gatt?.connected) this.device.gatt.disconnect();
  }

  /** Let go of the previous treadmill when another one is picked, so its disconnect can't pause this run. */
  private forget(next: BluetoothDevice) {
    const prev = this.device;
    if (!prev || prev === next) return;
    prev.removeEventListener("gattserverdisconnected", this.handleDisconnect);
    if (prev.gatt?.connected) prev.gatt.disconnect();
    this.cp = null;
  }

  async requestControl(): Promise<boolean> {
    const r = await this.cpWrite([OP_REQUEST_CONTROL]);
    this.events.log("Request control → " + resultText(r));
    return r === RESULT_OK;
  }

  async setIncline(pct: number): Promise<boolean> {
    const cmd = setInclineCommand(pct);
    let r = await this.cpWrite(cmd);
    if (r === RESULT_NOT_PERMITTED) {
      // lost control (e.g. after stop) → ask again once
      if (await this.requestControl()) r = await this.cpWrite(cmd);
    }
    this.events.log(`Set incline ${pct.toFixed(1)}% → ${resultText(r)}`);
    return r === RESULT_OK;
  }

  /** Pause the belt (FTMS Stop or Pause, "pause"). */
  pause(): Promise<boolean> {
    return this.command([OP_STOP_PAUSE, STOP_PAUSE_PAUSE], "Pause belt");
  }

  /** Stop the belt for good (FTMS Stop or Pause, "stop"). */
  stop(): Promise<boolean> {
    return this.command([OP_STOP_PAUSE, STOP_PAUSE_STOP], "Stop belt");
  }

  /** Start or resume the belt (FTMS Start or Resume). */
  resume(): Promise<boolean> {
    return this.command([OP_START_RESUME], "Resume belt");
  }

  private async command(bytes: number[], label: string): Promise<boolean> {
    let r = await this.cpWrite(bytes);
    if (r === RESULT_NOT_PERMITTED && (await this.requestControl())) r = await this.cpWrite(bytes);
    this.events.log(`${label} → ${resultText(r)}`);
    return r === RESULT_OK;
  }

  /** Control point writes go one at a time: each waits for its response. */
  private cpWrite(bytes: number[]): Promise<ControlResult> {
    const run = this.cpQueue.then(() => this.cpWriteNow(bytes));
    this.cpQueue = run.catch(() => {});
    return run;
  }

  private async cpWriteNow(bytes: number[]): Promise<ControlResult> {
    if (!this.cp) throw new Error("Not connected");
    const op = bytes[0];
    const p = new Promise<ControlResult>((resolve) => {
      this.cpPending = { op, resolve };
      setTimeout(() => {
        if (this.cpPending?.op === op) {
          this.cpPending = null;
          resolve(RESULT_TIMEOUT);
        }
      }, 3000);
    });
    await this.cp.writeValueWithResponse(new Uint8Array(bytes));
    return p;
  }

  private handleControlResponse = (e: Event) => {
    const dv = valueOf(e);
    if (dv.getUint8(0) !== OP_RESPONSE) return;
    const op = dv.getUint8(1);
    const result = dv.getUint8(2);
    if (this.cpPending?.op === op) {
      this.cpPending.resolve(result);
      this.cpPending = null;
    }
  };

  private handleData = (e: Event) => {
    const dv = valueOf(e);
    const { more, data } = parseTreadmillData(dv);
    this.logRaw(dv, data);
    this.data = { ...this.data, ...data };
    if (more) return; // wait for the rest of the record
    this.events.onRecord(this.data);
  };

  /** The first few packets after connecting, then one every 30 s, raw and parsed: for checking what the treadmill sends. */
  private logRaw(dv: DataView, data: TreadmillData) {
    const now = Date.now();
    if (this.rawLogged >= 4 && now - this.rawLoggedAt < 30_000) return;
    this.rawLogged++;
    this.rawLoggedAt = now;
    const hex = Array.from(new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength), (b) => b.toString(16).padStart(2, "0"));
    const parsed = Object.entries(data)
      .map(([k, v]) => `${k}=${v}`)
      .join(" ");
    this.events.log(`Treadmill data ${hex.join(" ")} → ${parsed || "nothing"}`);
  }

  private handleStatus = (e: Event) => this.events.log("Machine status: 0x" + valueOf(e).getUint8(0).toString(16));

  private handleDisconnect = () => {
    this.cp = null;
    this.events.onDisconnect();
  };
}
