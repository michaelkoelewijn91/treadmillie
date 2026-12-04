/** 125 → "2:05" */
export const minSec = (totalSeconds: number) =>
  `${Math.floor(totalSeconds / 60)}:${String(totalSeconds % 60).padStart(2, "0")}`;

/** Parse a numeric input like the original page did: `+value || fallback`. */
export const num = (value: string, fallback = 0) => Number(value) || fallback;
