// Running Speed & Cadence (RSC) and Heart Rate services. A Garmin watch in
// "Virtual Run" mode broadcasts as a standard RSC sensor.

export const RSC_SERVICE = 0x1814;
export const RSC_MEASUREMENT = 0x2a53;
export const HR_SERVICE = 0x180d;
export const HR_MEASUREMENT = 0x2a37;
export const BATTERY_SERVICE = 0x180f;
export const BATTERY_LEVEL = 0x2a19;

export interface RscData {
  speedKmh: number;
  cadence: number;
  strideM?: number;
  distanceM?: number;
  running: boolean;
}

export function parseRSC(dv: DataView): RscData {
  const f = dv.getUint8(0);
  let o = 1;
  const d: RscData = { speedKmh: (dv.getUint16(o, true) / 256) * 3.6, cadence: 0, running: false }; // 1/256 m/s
  o += 2;
  d.cadence = dv.getUint8(o);
  o += 1;
  if (f & 1) { d.strideM = dv.getUint16(o, true) / 100; o += 2; }
  if (f & 2) { d.distanceM = dv.getUint32(o, true) / 10; o += 4; } // 1/10 m
  d.running = !!(f & 4);
  return d;
}

export function parseHR(dv: DataView): number {
  const f = dv.getUint8(0);
  return f & 1 ? dv.getUint16(1, true) : dv.getUint8(1);
}
