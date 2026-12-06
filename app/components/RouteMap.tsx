import "leaflet/dist/leaflet.css";
import type { LatLngTuple, Map as LeafletMap, CircleMarker, Polyline } from "leaflet";
import { useEffect, useRef } from "react";
import { reducedMotion } from "./motion";

// Leaflet with the free OpenStreetMap tiles (no key). They are light, so the
// tile pane gets a CSS filter (app.css) that turns them into a night map.
// Leaflet touches `window` when it loads, so it is imported inside the
// effect: never during pre-rendering.

const TILES = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

const LIME = "#c6f432";
const NIGHT = "#0f1433";

export interface MapView {
  lat: number;
  lon: number;
  zoom: number;
}

interface Props {
  /** where the map opens; later changes move it (search, my location) */
  view: MapView;
  start: { lat: number; lon: number } | null;
  /** the generated loop, [lat, lon, ele] */
  points: [number, number, number][] | null;
  onPick: (lat: number, lon: number) => void;
  onMove?: (v: MapView) => void;
  className?: string;
}

export function RouteMap({ view, start, points, onPick, onMove, className = "" }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);
  const L = useRef<typeof import("leaflet") | null>(null);
  const marker = useRef<CircleMarker | null>(null);
  const line = useRef<{ glow: Polyline; main: Polyline } | null>(null);
  const handlers = useRef({ onPick, onMove });
  handlers.current = { onPick, onMove };

  // create the map once
  useEffect(() => {
    let cancelled = false;
    let stopObserving = () => {};
    void import("leaflet").then((mod) => {
      const leaflet = (mod as { default?: typeof import("leaflet") }).default ?? mod;
      if (cancelled || !box.current) return;
      L.current = leaflet;
      const m = leaflet.map(box.current, { zoomControl: true, attributionControl: true });
      m.setView([view.lat, view.lon], view.zoom);
      leaflet.tileLayer(TILES, { attribution: ATTRIBUTION, maxZoom: 19 }).addTo(m);
      m.on("click", (e) => handlers.current.onPick(e.latlng.lat, e.latlng.lng));
      m.on("moveend", () => {
        const c = m.getCenter();
        handlers.current.onMove?.({ lat: c.lat, lon: c.lng, zoom: m.getZoom() });
      });
      map.current = m;
      // the box changes size when the result card appears below it: keep the loop in view
      const ro = new ResizeObserver(() => {
        m.invalidateSize();
        if (line.current) m.fitBounds(line.current.main.getBounds(), { padding: [32, 32], animate: false });
      });
      ro.observe(box.current);
      stopObserving = () => ro.disconnect();
      setStart.current();
      setLine.current();
    });
    return () => {
      cancelled = true;
      stopObserving();
      map.current?.remove();
      map.current = null;
      marker.current = null;
      line.current = null;
    };
  }, []);

  // follow `view` when the page moves it
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const c = m.getCenter();
    if (Math.abs(c.lat - view.lat) > 1e-6 || Math.abs(c.lng - view.lon) > 1e-6 || m.getZoom() !== view.zoom)
      m.setView([view.lat, view.lon], view.zoom);
  }, [view.lat, view.lon, view.zoom]);

  // start marker
  const setStart = useRef(() => {});
  setStart.current = () => {
    const m = map.current;
    const leaflet = L.current;
    if (!m || !leaflet) return;
    if (!start) {
      marker.current?.remove();
      marker.current = null;
      return;
    }
    if (!marker.current) {
      marker.current = leaflet
        .circleMarker([start.lat, start.lon], {
          radius: 9,
          color: NIGHT,
          weight: 3,
          fillColor: LIME,
          fillOpacity: 1,
          interactive: false,
        })
        .addTo(m);
    } else marker.current.setLatLng([start.lat, start.lon]);
    marker.current.bringToFront();
  };
  useEffect(() => setStart.current(), [start?.lat, start?.lon]);

  // the loop
  const setLine = useRef(() => {});
  setLine.current = () => {
    const m = map.current;
    const leaflet = L.current;
    if (!m || !leaflet) return;
    line.current?.glow.remove();
    line.current?.main.remove();
    line.current = null;
    if (!points?.length) return;
    const ll: LatLngTuple[] = points.map(([lat, lon]) => [lat, lon]);
    const glow = leaflet.polyline(ll, { color: LIME, weight: 12, opacity: 0.18, interactive: false }).addTo(m);
    const main = leaflet.polyline(ll, { color: LIME, weight: 4, opacity: 1, interactive: false }).addTo(m);
    line.current = { glow, main };
    marker.current?.bringToFront();
    if (reducedMotion()) {
      m.fitBounds(main.getBounds(), { padding: [32, 32], animate: false });
      return;
    }
    // glide to the loop while it draws itself on from the start. pathLength="1" keeps
    // the dash measured in "share of the loop", so the zoom can redraw the path under it.
    m.flyToBounds(main.getBounds(), { padding: [32, 32], duration: 0.9 });
    for (const pl of [glow, main]) {
      const path = pl.getElement() as SVGPathElement | undefined;
      if (!path) continue;
      path.setAttribute("pathLength", "1");
      path.classList.add("draw-on");
      path.addEventListener(
        "animationend",
        () => {
          path.classList.remove("draw-on");
          path.removeAttribute("pathLength");
        },
        { once: true },
      );
    }
  };
  useEffect(() => setLine.current(), [points]);

  return (
    <div
      ref={box}
      role="application"
      aria-label="Map. Click to set the start point."
      className={`trail-map cursor-crosshair ${className}`}
    />
  );
}
