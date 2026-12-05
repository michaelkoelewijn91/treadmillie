// Turns a device's running distance counter into metres moved, safely.
//
// Treadmills and watches send a total that normally only goes up, but it can
// restart at 0 (belt stopped and started again, a new workout on the console,
// a reconnect) or jump on a bad packet. Counting the steps between readings,
// instead of "now minus the reading at the start", keeps one restart from
// throwing away what was already run.

/** Faster than anyone runs on a treadmill; a bigger step is a glitch. */
const MAX_KMH = 30;
/** slack for counters that only report whole tens of metres, or a late packet */
const SLACK_M = 15;

export type StepKind = "first" | "ok" | "restart" | "jump";

export interface Step {
  /** metres moved since the last reading */
  m: number;
  kind: StepKind;
}

/**
 * The distance moved between two readings of a counter.
 * `prev`: the last reading (null for the first one), `now`: this reading,
 * `dtS`: seconds between them, `speedKmh`: live speed, used when the counter can't be trusted.
 */
export function counterStep(prev: number | null, now: number, dtS: number, speedKmh: number | undefined): Step {
  if (prev === null) return { m: 0, kind: "first" };
  const step = now - prev;
  const maxStep = (MAX_KMH / 3.6) * dtS + SLACK_M;
  if (step >= 0 && step <= maxStep) return { m: step, kind: "ok" };
  const bySpeed = speedKmh ? (speedKmh / 3.6) * Math.min(dtS, 5) : 0;
  // back near 0: the counter restarted, so what it shows now was run since then
  if (step < 0 && now >= 0 && now <= maxStep) return { m: now, kind: "restart" };
  // a little back: rounding or a late packet, nothing moved
  if (step < 0 && step >= -SLACK_M) return { m: 0, kind: "ok" };
  // anything else is a bad reading: go by speed for this bit
  return { m: bySpeed, kind: "jump" };
}
