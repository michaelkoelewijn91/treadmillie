import { useSyncExternalStore } from "react";

export type PartOfDay = "night" | "morning" | "day";

/**
 * Runs inline in <head>, before first paint: sets <html data-sky> from the local
 * clock (night from 18:00 to 4:00, morning until 10:00, day otherwise) and keeps
 * it current. The colors and scenes follow it through CSS. Self-contained,
 * because it is serialized into the page.
 */
export function applySky() {
  const THEME_COLOR = { night: "#0f1433", morning: "#1a1030", day: "#0d2c66" };
  const set = () => {
    const h = new Date().getHours();
    const sky = h >= 18 || h < 4 ? "night" : h < 10 ? "morning" : "day";
    const root = document.documentElement;
    if (root.dataset.sky === sky) return;
    root.dataset.sky = sky;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", THEME_COLOR[sky]);
  };
  set();
  setInterval(set, 60_000);
}

export const SKY_SCRIPT = `(${applySky.toString()})()`;

const read = (): PartOfDay => (document.documentElement.dataset.sky as PartOfDay | undefined) ?? "night";

function subscribe(onChange: () => void) {
  const obs = new MutationObserver(onChange);
  obs.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-sky"],
  });
  return () => obs.disconnect();
}

/**
 * The local part of the day, for copy like "Tonight's stage". The pre-rendered
 * HTML says "night"; the client reads <html data-sky> once hydrated. Where a
 * flash would show, prefer the .sky-night / .sky-lit classes instead.
 */
export function usePartOfDay(): PartOfDay {
  return useSyncExternalStore(subscribe, read, () => "night");
}
