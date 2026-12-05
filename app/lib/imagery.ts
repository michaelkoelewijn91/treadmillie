import type { GpxRoute } from "./gpx";

// Sharp aerial photos for the flyover's "Satellite" view, from national
// mapping agencies that publish them as open data, free and without a key.
// The global layer underneath is Sentinel-2 at 10 m per pixel: fine from a
// plane, soft from a chase camera 230 m behind you, where the view needs
// about 1 m per pixel. These sources are 0.1–1 m. Each covers one country
// (plus, for swisstopo, a strip across the border); elsewhere Sentinel-2
// shows through. No browser APIs here.

export type Box = [number, number, number, number];

export interface AerialSource {
  id: string;
  /** XYZ template with {z}/{x}/{y} */
  tiles: string;
  /** west, south, east, north (degrees): tiles are only asked for inside these boxes, a rough outline of the country */
  boxes: Box[];
  /** deepest zoom we ask for; the camera's nearest ground needs ~z18 */
  maxzoom: number;
  attribution: string;
  /**
   * true when tiles on the border come back half photo, half plain white:
   * the white that touches the tile's edge is made see-through. (Tiles that
   * are entirely one colour, or 404, are dropped for every source.)
   */
  whiteEdges: boolean;
}

/**
 * Drawn in this order, later ones on top where boxes overlap. swisstopo goes
 * low: past the Swiss border it fills in with coarse, blocky imagery, which
 * the neighbours' own photos should cover. The others are see-through
 * outside their country.
 */
export const AERIAL_SOURCES: AerialSource[] = [
  {
    id: "usgs",
    // USDA NAIP, ~1 m, public domain; the service stops at z16
    tiles: "https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}",
    boxes: [[-125, 24.4, -66.9, 49.4]],
    maxzoom: 16,
    attribution: '<a href="https://www.usgs.gov/programs/national-geospatial-program/national-map" target="_blank">USGS The National Map</a>',
    whiteEdges: false,
  },
  {
    id: "swisstopo",
    tiles: "https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.swissimage/default/current/3857/{z}/{x}/{y}.jpeg",
    boxes: [[5.9, 45.75, 10.55, 47.85]],
    maxzoom: 18,
    attribution: '<a href="https://www.swisstopo.admin.ch" target="_blank">SWISSIMAGE © swisstopo</a>',
    whiteEdges: false,
  },
  {
    id: "pnoa",
    tiles:
      "https://www.ign.es/wmts/pnoa-ma?service=WMTS&request=GetTile&version=1.0.0&Format=image/jpeg&layer=OI.OrthoimageCoverage&style=default&tilematrixset=GoogleMapsCompatible&TileMatrix={z}&TileRow={y}&TileCol={x}",
    boxes: [[-9.4, 35.9, 4.4, 43.9]],
    maxzoom: 18,
    attribution: '<a href="https://pnoa.ign.es" target="_blank">PNOA © Instituto Geográfico Nacional de España</a> (CC BY 4.0)',
    whiteEdges: true,
  },
  {
    id: "ign",
    tiles:
      "https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&FORMAT=image/jpeg&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}",
    boxes: [
      [-5.3, 42.3, 7.1, 46.5],
      [7.1, 43.0, 7.75, 44.4],
      [-5.3, 46.5, 7.2, 47.5],
      [-5.3, 47.4, 8.3, 51.2],
      [8.5, 41.3, 9.6, 43.1],
    ],
    maxzoom: 18,
    attribution: '<a href="https://geoservices.ign.fr" target="_blank">Orthophotos © IGN</a> (Licence Ouverte)',
    whiteEdges: false,
  },
  {
    id: "pdok",
    tiles: "https://service.pdok.nl/hwh/luchtfotorgb/wmts/v1_0/Actueel_orthoHR/EPSG:3857/{z}/{x}/{y}.jpeg",
    boxes: [[3.2, 50.7, 7.3, 53.6]],
    maxzoom: 18,
    attribution: '<a href="https://www.pdok.nl" target="_blank">Luchtfoto © Beeldmateriaal Nederland / PDOK</a> (CC BY 4.0)',
    whiteEdges: true,
  },
  {
    id: "basemapat",
    tiles: "https://mapsneu.wien.gv.at/basemap/bmaporthofoto30cm/normal/google3857/{z}/{y}/{x}.jpeg",
    boxes: [
      [9.5, 46.8, 10.2, 47.6],
      [10.1, 46.6, 13.0, 47.75],
      [12.9, 46.35, 17.2, 49.05],
    ],
    maxzoom: 18,
    attribution: '<a href="https://basemap.at" target="_blank">© basemap.at</a> (CC BY 4.0)',
    whiteEdges: true,
  },
];

/** The route's box, grown by `marginKm` on each side (the view reaches a few km past the trail). */
export function routeBounds(route: GpxRoute, marginKm = 15): Box {
  let w = Infinity;
  let s = Infinity;
  let e = -Infinity;
  let n = -Infinity;
  for (const p of route.track) {
    w = Math.min(w, p.lon);
    e = Math.max(e, p.lon);
    s = Math.min(s, p.lat);
    n = Math.max(n, p.lat);
  }
  const dLat = marginKm / 111;
  const dLon = marginKm / (111 * Math.max(Math.cos(((s + n) / 2) * (Math.PI / 180)), 0.1));
  return [w - dLon, s - dLat, e + dLon, n + dLat];
}

const overlaps = (a: number[], b: number[]) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];

/** The aerial sources worth loading for this route: each country box that meets the area around it. */
export function aerialFor(route: GpxRoute): { source: AerialSource; bounds: Box; key: string }[] {
  if (!route.track.length) return [];
  const area = routeBounds(route);
  return AERIAL_SOURCES.flatMap((source) =>
    source.boxes.flatMap((bounds, i) => (overlaps(bounds, area) ? [{ source, bounds, key: `${source.id}-${i}` }] : [])),
  );
}

/**
 * Whether a decoded tile is one flat colour (what most of these services
 * send outside their country).
 */
export function isFlat(rgba: Uint8ClampedArray, tolerance = 6): boolean {
  if (rgba.length < 4) return true;
  const r = rgba[0];
  const g = rgba[1];
  const b = rgba[2];
  for (let i = 0; i < rgba.length; i += 4) {
    if (Math.abs(rgba[i] - r) > tolerance || Math.abs(rgba[i + 1] - g) > tolerance || Math.abs(rgba[i + 2] - b) > tolerance)
      return false;
  }
  return true;
}

/** JPEG blurs the white fill a little; anything this bright in all channels counts as fill. */
const WHITE = 247;
const isWhite = (d: Uint8ClampedArray, i: number) => d[i] >= WHITE && d[i + 1] >= WHITE && d[i + 2] >= WHITE;

/**
 * Makes the white fill around a country's edge see-through, in place: a
 * flood fill from white pixels on the tile's border, so white roofs or snow
 * inside the photo stay. Returns how many pixels it cleared.
 */
export function clearWhiteEdges(rgba: Uint8ClampedArray, w: number, h: number): number {
  const stack: number[] = [];
  const seen = new Uint8Array(w * h);
  const push = (x: number, y: number) => {
    const p = y * w + x;
    if (seen[p] || !isWhite(rgba, p * 4)) return;
    seen[p] = 1;
    stack.push(p);
  };
  for (let x = 0; x < w; x++) {
    push(x, 0);
    push(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    push(0, y);
    push(w - 1, y);
  }
  let n = 0;
  while (stack.length) {
    const p = stack.pop()!;
    rgba[p * 4 + 3] = 0;
    n++;
    const x = p % w;
    const y = (p - x) / w;
    if (x > 0) push(x - 1, y);
    if (x < w - 1) push(x + 1, y);
    if (y > 0) push(x, y - 1);
    if (y < h - 1) push(x, y + 1);
  }
  return n;
}
