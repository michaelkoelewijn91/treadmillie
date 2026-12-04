/** 125 → "2:05" */
export const minSec = (totalSeconds: number) =>
  `${Math.floor(totalSeconds / 60)}:${String(Math.floor(totalSeconds) % 60).padStart(2, "0")}`;

/** 4368 → "1:12:48" */
export const hms = (totalSeconds: number) => {
  const s = Math.max(0, Math.floor(totalSeconds));
  return `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};

/** km/h → "7:54" per km, or "–" when standing still */
export const pace = (kmh: number | undefined) => (kmh && kmh > 0.5 ? minSec(Math.round(3600 / kmh)) : "–");

/** metres → "9.24" km */
export const km = (m: number, digits = 2) => (m / 1000).toFixed(digits);

/** metres → "240 m" below 1 km, "1.2 km" above */
export const shortDist = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`);

/** −3 → "−3" with a real minus sign */
export const signed = (n: number, digits = 0) => (n < 0 ? "−" + Math.abs(n).toFixed(digits) : n.toFixed(digits));

/** Parse a numeric input like the original page did: `+value || fallback`. */
export const num = (value: string, fallback = 0) => Number(value) || fallback;
