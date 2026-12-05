import "maplibre-gl/dist/maplibre-gl.css";
// MapLibre's tile worker as a file of its own: bundlers move the library, so it can't find it on its own
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import type {
  CameraOptions,
  ExpressionSpecification,
  LayerSpecification,
  Map as MlMap,
  Marker,
  SourceSpecification,
  StyleSpecification,
} from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import {
  angleDiff,
  bearingTo,
  easeAngle,
  gradeGradient,
  follow,
  lineBetween,
  lngLatAt,
  nextPeak,
  offset,
  SmoothDistance,
  type LngLat,
} from "~/lib/flyover";
import { haversine, type GpxRoute } from "~/lib/gpx";
import { eleAt, findClimbs } from "~/lib/route-analysis";

// A 3D flyover of the route with MapLibre GL, using only free sources that
// need no key:
//  - terrain: Mapzen's Terrarium elevation tiles, open data on AWS
//    (registry.opendata.aws/terrain-tiles), global, ~30 m in most places;
//  - "Map" and "Night": OpenFreeMap's vector styles (OpenStreetMap data, no
//    key, no request limits).
// The map is only a picture: distance comes from the run (Garmin RSC or the
// treadmill) and the incline still comes from the GPX heights.
// MapLibre touches `window` when it loads, so it is imported inside the effect.

export type FlyoverMode = "chase" | "top" | "peak";
export type FlyoverImagery = "map" | "night";

/** Another runner on the route, e.g. the Boss climbs ghost: drawn as a labelled dot at `d` metres. */
export interface FlyoverMarker {
  id: string;
  /** metres along the route */
  d: number;
  label?: string;
  /** CSS colour of the dot */
  color: string;
}

interface Props {
  route: GpxRoute;
  /** metres along the route, from the run's distance source */
  distM: number;
  speedKmh: number | undefined;
  /** false while paused: the marker stops instead of running on at the last speed */
  moving: boolean;
  mode: FlyoverMode;
  imagery: FlyoverImagery;
  /** phones: lower-resolution terrain, lighter hillshade, no 3D buildings, 30 fps, 1× pixels */
  lite: boolean;
  /** terrain exaggeration: 1 is true height; more makes slopes and ridges stand out */
  relief: number;
  markers?: FlyoverMarker[];
  className?: string;
}

const DEM_TILES = "https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{x}/{y}.png";
const DEM_ATTRIBUTION =
  '<a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank">Terrain: Mapzen, AWS Open Data</a>';
const OFM = "https://tiles.openfreemap.org/styles/";

const LIME = "#c6f432";

/** Look this far ahead along the route for the camera's heading. */
const AIM_M = 100;
/**
 * Chase camera: this far behind and above the runner, low enough that
 * ridges ahead rise above the horizon instead of lying flat below it.
 */
const CHASE_BACK_M = 150;
const CHASE_UP_M = 45;
/** …tilted so you show this many degrees below the middle of the view (it's ~37° tall), which puts the horizon in the upper third. */
const YOU_BELOW_DEG = 11;
/** Look-ahead camera: further back and higher, aimed at the next summit. */
const PEAK_BACK_M = 220;
const PEAK_UP_M = 130;
/** Keep the line of sight from the camera to you at least this far above any ground in between. */
const CLEAR_M = 12;
/** Aim between you and the summit, but never so high that you drop out of the bottom. */
const PEAK_YOU_BELOW_DEG = 8;
const TOP_ZOOM = 15.6;
/** Smoothing time constants, seconds. */
const BEARING_TAU = 1.3;
const ALT_TAU = 0.8;
/** Seconds to blend from one view mode to the next. */
const MODE_BLEND_S = 1.4;

const styleSource = (imagery: FlyoverImagery) => `${OFM}${imagery === "night" ? "dark" : "liberty"}`;

interface Lines {
  route: GeoJSON.Feature;
  done: GeoJSON.Feature;
  /** `line-gradient` colouring the route by grade, as the Grade ahead chart does */
  colors: ExpressionSpecification;
}
const lineFeature = (coords: [number, number][]): GeoJSON.Feature => ({
  type: "Feature",
  properties: {},
  geometry: { type: "LineString", coordinates: coords },
});

interface Look {
  lite: boolean;
  imagery: FlyoverImagery;
  relief: number;
}

/**
 * Hillshade per base map: a low sun from the north-west, fixed to the map so
 * shadows don't swing as the camera turns.
 */
const hillshade = (imagery: FlyoverImagery, lite: boolean) => ({
  "hillshade-method": "combined" as const,
  "hillshade-illumination-anchor": "map" as const,
  "hillshade-illumination-direction": 315,
  "hillshade-illumination-altitude": 25,
  "hillshade-exaggeration": (imagery === "night" ? 0.5 : 0.6) * (lite ? 0.8 : 1),
  "hillshade-shadow-color": imagery === "night" ? "#070a1f" : "#1b2440",
  "hillshade-highlight-color": imagery === "night" ? "#2b3170" : "#fff6e0",
  "hillshade-accent-color": imagery === "night" ? "#060914" : "#2a3352",
});

/**
 * Sky and distance haze: a gradient to a pale horizon, and fog that thickens
 * with distance, so far ridges fade and near ones stand out. Night stays dark.
 */
const skyFor = (imagery: FlyoverImagery) =>
  imagery === "night"
    ? {
        "sky-color": "#0b1033",
        "horizon-color": "#3a3a7a",
        "fog-color": "#232a62",
        "sky-horizon-blend": 0.7,
        "horizon-fog-blend": 0.7,
        "fog-ground-blend": 0.45,
      }
    : {
        "sky-color": "#2f5fa8",
        "horizon-color": "#d6e3f2",
        "fog-color": "#bccde2",
        "sky-horizon-blend": 0.75,
        "horizon-fog-blend": 0.85,
        "fog-ground-blend": 0.4,
      };

/** Adds terrain, hillshade, sky and the route to whichever base style is loaded. */
function withFlyover(style: StyleSpecification, lines: Lines, { lite, imagery, relief }: Look): StyleSpecification {
  const dem = (): SourceSpecification => ({
    type: "raster-dem",
    tiles: [DEM_TILES],
    encoding: "terrarium",
    tileSize: 256,
    // the data is ~30 m: z14 is plenty, and phones stop at z12 (4× fewer tiles)
    maxzoom: lite ? 12 : 14,
    attribution: DEM_ATTRIBUTION,
  });
  const sources: Record<string, SourceSpecification> = {
    ...style.sources,
    "fly-dem": dem(),
    // lineMetrics: a gradient along the line needs `line-progress`
    "fly-route": { type: "geojson", data: lines.route, lineMetrics: true },
    "fly-done": { type: "geojson", data: lines.done },
  };
  // 3D buildings are lovely but heavy, and mostly hide the trail
  let layers = style.layers.filter((l) => l.type !== "fill-extrusion" || !lite);
  // HD shades from a source of its own (MapLibre's advice); phones share the terrain's tiles
  if (!lite) sources["fly-hs"] = dem();
  const firstSymbol = layers.findIndex((l) => l.type === "symbol");
  const hs: LayerSpecification = {
    id: "fly-hillshade",
    type: "hillshade",
    source: lite ? "fly-dem" : "fly-hs",
    paint: hillshade(imagery, lite),
  };
  layers = firstSymbol < 0 ? [...layers, hs] : [...layers.slice(0, firstSymbol), hs, ...layers.slice(firstSymbol)];
  const round = { "line-cap": "round", "line-join": "round" } as const;
  layers = [
    ...layers,
    {
      id: "fly-glow",
      type: "line",
      source: "fly-route",
      layout: round,
      paint: {
        "line-gradient": lines.colors,
        "line-width": 14,
        "line-opacity": 0.22,
        "line-blur": 4,
      },
    },
    {
      id: "fly-ahead",
      type: "line",
      source: "fly-route",
      layout: round,
      paint: { "line-gradient": lines.colors, "line-width": 5 },
    },
    {
      id: "fly-done",
      type: "line",
      source: "fly-done",
      layout: round,
      // dark, so it can't be mistaken for the downhill blue ahead
      paint: { "line-color": "#262c66", "line-width": 5, "line-opacity": 0.9 },
    },
  ];
  return {
    ...style,
    sources,
    layers,
    terrain: { source: "fly-dem", exaggeration: relief },
    sky: skyFor(imagery),
  };
}

function markerEl(color: string, label: string | undefined, main: boolean): HTMLElement {
  const el = document.createElement("div");
  el.className = "fly-marker";
  if (label) {
    const tag = document.createElement("span");
    tag.className = "fly-marker-label";
    tag.style.background = color;
    tag.textContent = label;
    el.append(tag);
  }
  const dot = document.createElement("span");
  dot.className = main ? "fly-marker-dot fly-marker-you" : "fly-marker-dot";
  dot.style.background = color;
  el.append(dot);
  return el;
}

const RAD = Math.PI / 180;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smoothstep = (t: number) => t * t * (3 - 2 * t);

type Cam = Required<Pick<CameraOptions, "zoom" | "pitch" | "bearing" | "elevation">> & { center: LngLat };

function blend(a: Cam, b: Cam, t: number): Cam {
  return {
    center: {
      lng: lerp(a.center.lng, b.center.lng, t),
      lat: lerp(a.center.lat, b.center.lat, t),
    },
    zoom: lerp(a.zoom, b.zoom, t),
    pitch: lerp(a.pitch, b.pitch, t),
    bearing: a.bearing + angleDiff(a.bearing, b.bearing) * t,
    elevation: lerp(a.elevation, b.elevation, t),
  };
}

export function Flyover(props: Props) {
  const box = useRef<HTMLDivElement>(null);
  const live = useRef(props);
  live.current = props;
  const [failed, setFailed] = useState(false);
  const mapRef = useRef<MlMap | null>(null);
  const smooth = useRef(new SmoothDistance());
  const shownImagery = useRef(props.imagery);
  const { route, lite, imagery, relief } = props;

  // a new reading from the run
  smooth.current.update(
    props.distM,
    (props.speedKmh ?? 0) / 3.6,
    typeof performance === "undefined" ? 0 : performance.now(),
  );

  useEffect(() => {
    let cancelled = false;
    let raf = 0;
    let cleanup = () => {};
    void import("maplibre-gl").then((mod) => {
      const ml = (mod as { default?: typeof import("maplibre-gl") }).default ?? mod;
      if (cancelled || !box.current) return;
      ml.setWorkerUrl(workerUrl);
      const climbs = findClimbs(route, 30, 20);
      const start = lngLatAt(route, live.current.distM);
      const lines: Lines = {
        route: lineFeature(lineBetween(route, 0, route.total)),
        done: lineFeature(lineBetween(route, 0, live.current.distM)),
        colors: gradeGradient(route) as ExpressionSpecification,
      };
      let map: MlMap;
      try {
        map = new ml.Map({
          container: box.current,
          style: styleSource(live.current.imagery),
          transformStyle: (_prev, next) =>
            withFlyover(next, lines, { lite, imagery: live.current.imagery, relief: live.current.relief }),
          center: [start.lng, start.lat],
          zoom: 14,
          pitch: 60,
          maxPitch: 85,
          interactive: false,
          centerClampedToGround: false,
          attributionControl: { compact: true },
          pixelRatio: lite ? 1 : Math.min(window.devicePixelRatio || 1, 2),
          canvasContextAttributes: { antialias: !lite },
          maxTileCacheSize: lite ? 60 : null,
          fadeDuration: lite ? 0 : 300,
        });
      } catch {
        setFailed(true);
        return;
      }
      mapRef.current = map;
      // the map was built with this imagery: a later switch compares against it, not a switch made while it loaded
      shownImagery.current = live.current.imagery;
      map.on("error", (e) => console.warn("flyover:", e.error?.message ?? e));

      const you = new ml.Marker({ element: markerEl(LIME, undefined, true) }).setLngLat(start).addTo(map);
      const others = new Map<string, Shown>();

      const ro = new ResizeObserver(() => map.resize());
      ro.observe(box.current);

      // per-frame state
      let lastT = 0;
      let lastDraw = 0;
      let lastLine = 0;
      let bearing: number | null = null;
      let peakBearing: number | null = null;
      let youAlt: number | null = null;
      let camHeight: number | null = null;
      let camBack: number | null = null;
      let tilt: number | null = null;
      let mode = live.current.mode;
      let prevCam: Cam | null = null;
      let blendT = 1;

      /**
       * Ground height under p, as drawn: the DEM when its tile is in (MapLibre
       * already scales it by the exaggeration), else a GPX-based height, scaled here.
       */
      const ground = (p: LngLat, fallback: number) => {
        const h = map.queryTerrainElevation([p.lng, p.lat]);
        const ex = map.getTerrain()?.exaggeration ?? 1;
        return h === null || (h === 0 && Math.abs(fallback) > 30) ? fallback * ex : h;
      };

      const camFor = (m: FlyoverMode, d: number, here: LngLat, dt: number): Cam => {
        const alt = youAlt!;
        if (m === "top")
          return {
            center: here,
            zoom: lite ? TOP_ZOOM - 0.4 : TOP_ZOOM,
            pitch: 0,
            bearing: bearing!,
            elevation: alt,
          };
        // camera behind you along the heading, a fixed height above the ground (or you, if that's higher);
        // tilted so you sit a little below the middle, and in "peak" so the summit fits in too
        let back = CHASE_BACK_M;
        let up = CHASE_UP_M;
        let heading = bearing!;
        let peak: { at: LngLat; alt: number } | null = null;
        if (m === "peak") {
          const pk = nextPeak(route, d, climbs);
          if (pk.d - d > 80) {
            const at = lngLatAt(route, pk.d);
            peakBearing = easeAngle(peakBearing, bearingTo(here, at), dt, BEARING_TAU);
            heading = peakBearing;
            back = PEAK_BACK_M;
            up = PEAK_UP_M;
            peak = { at, alt: ground(at, eleAt(route, pk.d)) };
          }
        }
        // A low camera must still see you over a bump or a hillside in between. Try coming
        // closer first (keeps the low, horizon-filled view), and only lift when that isn't enough.
        let pick = { back, need: Infinity, lift: Infinity };
        for (const b of [back, back * 0.7, back * 0.45]) {
          const at = offset(here, heading + 180, b);
          const base = Math.max(ground(at, alt), alt) + up;
          let need = base;
          for (const f of [0.25, 0.5, 0.75]) {
            const p = offset(at, heading, b * f);
            need = Math.max(need, (ground(p, alt) + CLEAR_M - alt * f) / (1 - f));
          }
          if (need - base < pick.lift) pick = { back: b, need, lift: need - base };
          if (need - base < 8) break;
        }
        camBack = camBack === null ? pick.back : lerp(camBack, pick.back, follow(dt, ALT_TAU));
        back = camBack;
        const cam = offset(here, heading + 180, back);
        camHeight = camHeight === null ? pick.need : lerp(camHeight, pick.need, follow(dt, ALT_TAU));
        const camAlt = camHeight;
        const toYou = Math.atan2(camAlt - alt, back) / RAD;
        let aim = toYou - YOU_BELOW_DEG;
        if (peak) {
          const toPeak =
            Math.atan2(
              camAlt - peak.alt,
              back + haversine({ lat: here.lat, lon: here.lng }, { lat: peak.at.lat, lon: peak.at.lng }),
            ) / RAD;
          aim = Math.max((toYou + toPeak) / 2, toYou - PEAK_YOU_BELOW_DEG);
        }
        tilt = tilt === null ? aim : lerp(tilt, aim, follow(dt, BEARING_TAU));
        // look at where that ray meets your height: MapLibre places the camera from a camera point and a target
        const ahead = Math.min((camAlt - alt) / Math.tan(Math.max(tilt, 2) * RAD), 8000);
        const target = offset(cam, heading, Math.max(ahead, 1));
        const o = map.calculateCameraOptionsFromTo(
          new ml.LngLat(cam.lng, cam.lat),
          camAlt,
          new ml.LngLat(target.lng, target.lat),
          alt,
        );
        const c = o.center ? ml.LngLat.convert(o.center) : here;
        return {
          center: { lng: c.lng, lat: c.lat },
          zoom: o.zoom ?? 15,
          pitch: o.pitch ?? 60,
          bearing: o.bearing ?? heading,
          elevation: o.elevation ?? alt,
        };
      };

      const frame = (t: number) => {
        raf = requestAnimationFrame(frame);
        if (lite && t - lastDraw < 32) return; // 30 fps on phones
        const dt = lastT ? Math.min((t - lastT) / 1000, 0.25) : 0;
        lastT = t;
        lastDraw = t;
        const p = live.current;
        const d = Math.min(Math.max(smooth.current.step(t, dt, p.moving), 0), route.total);
        const here = lngLatAt(route, d);

        // heading: towards a point ~100 m on, or along the last stretch near the finish
        const from = d + AIM_M <= route.total ? here : lngLatAt(route, route.total - AIM_M);
        const aim = lngLatAt(route, Math.min(d + AIM_M, route.total));
        bearing = easeAngle(bearing, bearingTo(from, aim), dt, BEARING_TAU);
        const gpxEle = eleAt(route, d);
        const g = ground(here, gpxEle);
        youAlt = youAlt === null ? g : lerp(youAlt, g, follow(dt, ALT_TAU));

        you.setLngLat(here);
        syncMarkers(p.markers ?? [], others, map, ml, route, t, dt);

        if (p.mode !== mode) {
          prevCam = camFor(mode, d, here, dt);
          mode = p.mode;
          blendT = 0;
        }
        let cam = camFor(mode, d, here, dt);
        if (blendT < 1 && prevCam) {
          blendT = Math.min(blendT + dt / MODE_BLEND_S, 1);
          cam = blend(prevCam, cam, smoothstep(blendT));
        }
        map.jumpTo({ ...cam, center: [cam.center.lng, cam.center.lat] });

        if (t - lastLine > 1000) {
          lastLine = t;
          lines.done = lineFeature(lineBetween(route, 0, d));
          const src = map.getSource("fly-done");
          if (src && "setData" in src) (src as { setData: (f: GeoJSON.Feature) => void }).setData(lines.done);
        }
      };
      raf = requestAnimationFrame(frame);

      cleanup = () => {
        cancelAnimationFrame(raf);
        ro.disconnect();
        map.remove();
        mapRef.current = null;
      };
    });
    return () => {
      cancelled = true;
      cleanup();
    };
    // a new map for a new route or detail level; everything else is read live
  }, [route, lite]);

  // switch the base map, keeping terrain and the route
  useEffect(() => {
    const map = mapRef.current;
    if (!map || shownImagery.current === imagery) return;
    shownImagery.current = imagery;
    map.setStyle(styleSource(imagery), {
      transformStyle: (_prev, next) =>
        withFlyover(
          next!,
          {
            route: lineFeature(lineBetween(route, 0, route.total)),
            done: lineFeature(lineBetween(route, 0, live.current.distM)),
            colors: gradeGradient(route) as ExpressionSpecification,
          },
          { lite, imagery, relief: live.current.relief },
        ),
    });
  }, [imagery, route, lite]);

  // raise or flatten the terrain in place
  useEffect(() => {
    const map = mapRef.current;
    if (!map?.getTerrain()) return;
    map.setTerrain({ source: "fly-dem", exaggeration: relief });
  }, [relief]);

  if (failed)
    return (
      <div className={`grid place-items-center text-sm text-mist ${props.className ?? ""}`}>
        3D needs WebGL, which this browser doesn't offer.
      </div>
    );
  // MapLibre's own CSS makes its box `position: relative`, so the caller's layout goes on a wrapper
  return (
    <div aria-hidden="true" className={props.className}>
      <div ref={box} className="flyover size-full" />
    </div>
  );
}

interface Shown {
  marker: Marker;
  smooth: SmoothDistance;
}

/** Add, glide and remove the extra runners' dots. */
function syncMarkers(
  list: FlyoverMarker[],
  shown: Map<string, Shown>,
  map: MlMap,
  ml: typeof import("maplibre-gl"),
  route: GpxRoute,
  t: number,
  dt: number,
) {
  const ids = new Set(list.map((m) => m.id));
  for (const [id, s] of shown)
    if (!ids.has(id)) {
      s.marker.remove();
      shown.delete(id);
    }
  for (const m of list) {
    let s = shown.get(m.id);
    if (!s) {
      s = {
        marker: new ml.Marker({ element: markerEl(m.color, m.label, false) }),
        smooth: new SmoothDistance(),
      };
      s.marker.setLngLat(lngLatAt(route, m.d)).addTo(map);
      shown.set(m.id, s);
    }
    // markers are plain positions: ease towards each new one without running ahead
    s.smooth.update(m.d, 0, t);
    s.marker.setLngLat(lngLatAt(route, s.smooth.step(t, dt, false)));
  }
}
