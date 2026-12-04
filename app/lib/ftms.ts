// Fitness Machine Service (FTMS) – the open Bluetooth standard treadmills use
// to report speed/incline/distance and accept incline commands.

export const FTMS_SERVICE = 0x1826;
export const TREADMILL_DATA = 0x2acd;
export const CONTROL_POINT = 0x2ad9;
export const MACHINE_STATUS = 0x2ada;
export const INCLINE_RANGE = 0x2ad5;

export interface TreadmillData {
  speedKmh?: number;
  avgSpeedKmh?: number;
  distanceM?: number;
  inclinePct?: number;
  elevGainM?: number;
  kcal?: number;
  heartRate?: number;
  elapsedS?: number;
  powerW?: number;
}

export interface InclineRange {
  min: number;
  max: number;
  step: number;
}

/** Used until (or unless) the treadmill reports its own range. Cardiostrong IT70: -3 … 40 %. */
export const DEFAULT_INCLINE_RANGE: InclineRange = { min: -3, max: 40, step: 0.5 };

/**
 * Parse a Treadmill Data (0x2ACD) notification.
 * `more` = bit 0 set: this packet is part of a record split over several
 * notifications, so merge it and wait for the rest.
 */
export function parseTreadmillData(dv: DataView): { more: boolean; data: TreadmillData } {
  let o = 0;
  const f = dv.getUint16(o, true);
  o += 2;
  const d: TreadmillData = {};
  if (!(f & 1)) { d.speedKmh = dv.getUint16(o, true) / 100; o += 2; } // bit 0 inverted
  if (f & (1 << 1)) { d.avgSpeedKmh = dv.getUint16(o, true) / 100; o += 2; }
  if (f & (1 << 2)) { d.distanceM = dv.getUint16(o, true) | (dv.getUint8(o + 2) << 16); o += 3; }
  if (f & (1 << 3)) { d.inclinePct = dv.getInt16(o, true) / 10; o += 4; }
  if (f & (1 << 4)) { d.elevGainM = dv.getUint16(o, true) / 10; o += 4; }
  if (f & (1 << 5)) { o += 1; } // instantaneous pace
  if (f & (1 << 6)) { o += 1; } // average pace
  if (f & (1 << 7)) { d.kcal = dv.getUint16(o, true); o += 5; }
  if (f & (1 << 8)) { d.heartRate = dv.getUint8(o); o += 1; }
  if (f & (1 << 9)) { o += 1; } // MET
  if (f & (1 << 10)) { d.elapsedS = dv.getUint16(o, true); o += 2; }
  if (f & (1 << 11)) { o += 2; } // remaining time
  if (f & (1 << 12)) { d.powerW = dv.getInt16(o + 2, true); o += 4; }
  return { more: !!(f & 1), data: d };
}

/** Supported Inclination Range (0x2AD5). */
export function parseInclineRange(dv: DataView): InclineRange {
  return {
    min: dv.getInt16(0, true) / 10,
    max: dv.getInt16(2, true) / 10,
    step: Math.max(dv.getUint16(4, true) / 10, 0.1),
  };
}

// ---------- Control point ----------
export const OP_REQUEST_CONTROL = 0x00;
export const OP_SET_INCLINE = 0x03;
export const OP_START_RESUME = 0x07;
export const OP_STOP_PAUSE = 0x08;
export const STOP_PAUSE_STOP = 0x01;
export const STOP_PAUSE_PAUSE = 0x02;
export const OP_RESPONSE = 0x80;

/** 1 = success, 5 = control not permitted, -1 = timeout (ours, not FTMS) */
export type ControlResult = number;
export const RESULT_OK = 1;
export const RESULT_NOT_PERMITTED = 5;
export const RESULT_TIMEOUT = -1;

const RESULT_TEXT: Record<number, string> = {
  1: "OK",
  2: "not supported",
  3: "invalid value",
  4: "failed",
  5: "control not permitted",
  [-1]: "no response",
};
export const resultText = (r: ControlResult) => RESULT_TEXT[r] ?? `code ${r}`;

export function setInclineCommand(pct: number): number[] {
  const v = Math.round(pct * 10);
  return [OP_SET_INCLINE, v & 0xff, (v >> 8) & 0xff];
}
