export interface Waypoint {
  name: string;
  /** metres along the route */
  d: number;
}

export interface GpxRoute {
  name: string;
  fileName: string;
  /** GPX waypoints (aid stations etc.) that lie on the track, in route order */
  waypoints: Waypoint[];
  /** metres between samples in `ele` / `grade` */
  step: number;
  /** smoothed elevation every `step` metres */
  ele: number[];
  /** grade in % at each sample */
  grade: number[];
  total: number;
  ascent: number;
  descent: number;
  maxGrade: number;
}

interface Point {
  lat: number;
  lon: number;
  ele: number;
}

const STEP = 10; // resample every 10 m
const SMOOTH = 3; // ±3 samples = ±30 m – GPS elevation is noisy
const GRADE_WINDOW = 2; // grade over a 40 m window
const WAYPOINT_MAX_OFFSET = 300; // ignore waypoints further than this from the track

export function parseGpx(text: string, fileName: string): GpxRoute {
  const xml = new DOMParser().parseFromString(text, "application/xml");
  if (xml.getElementsByTagName("parsererror").length) throw new Error("not valid XML");
  let pts = [...xml.getElementsByTagNameNS("*", "trkpt")];
  if (!pts.length) pts = [...xml.getElementsByTagNameNS("*", "rtept")];
  if (pts.length < 2) throw new Error("no track points found");

  const raw: Point[] = pts
    .map((p) => ({
      lat: Number(p.getAttribute("lat")),
      lon: Number(p.getAttribute("lon")),
      ele: parseFloat(p.getElementsByTagNameNS("*", "ele")[0]?.textContent ?? ""),
    }))
    .filter((p) => !isNaN(p.ele));
  if (raw.length < 2) throw new Error("track has no elevation (<ele>) data");

  // cumulative distance
  const dist = [0];
  for (let i = 1; i < raw.length; i++) dist.push(dist[i - 1] + haversine(raw[i - 1], raw[i]));
  const total = dist[dist.length - 1];
  if (total < 50) throw new Error("route too short");

  // resample (linear interpolation)
  const ele: number[] = [];
  for (let d = 0, j = 0; d <= total; d += STEP) {
    while (j < dist.length - 2 && dist[j + 1] < d) j++;
    const span = dist[j + 1] - dist[j] || 1;
    const t = Math.min(Math.max((d - dist[j]) / span, 0), 1);
    ele.push(raw[j].ele + t * (raw[j + 1].ele - raw[j].ele));
  }

  // smooth elevation
  const sm = ele.map((_, i) => {
    let s = 0;
    let n = 0;
    for (let k = i - SMOOTH; k <= i + SMOOTH; k++) {
      if (k >= 0 && k < ele.length) { s += ele[k]; n++; }
    }
    return s / n;
  });

  // grade in %
  const grade = sm.map((_, i) => {
    const a = Math.max(0, i - GRADE_WINDOW);
    const b = Math.min(sm.length - 1, i + GRADE_WINDOW);
    return b > a ? ((sm[b] - sm[a]) / ((b - a) * STEP)) * 100 : 0;
  });

  let ascent = 0;
  let descent = 0;
  for (let i = 1; i < sm.length; i++) {
    const dz = sm[i] - sm[i - 1];
    if (dz > 0) ascent += dz;
    else descent -= dz;
  }

  // waypoints: snap each to the nearest track point
  const waypoints: Waypoint[] = [];
  for (const w of xml.getElementsByTagNameNS("*", "wpt")) {
    const p = { lat: Number(w.getAttribute("lat")), lon: Number(w.getAttribute("lon")) };
    if (isNaN(p.lat) || isNaN(p.lon)) continue;
    let best = Infinity;
    let bestJ = 0;
    raw.forEach((r, j) => {
      const dd = haversine(p, r);
      if (dd < best) { best = dd; bestJ = j; }
    });
    if (best > WAYPOINT_MAX_OFFSET) continue;
    const wName = childText(w, "name") || `Aid ${waypoints.length + 1}`;
    waypoints.push({ name: wName, d: dist[bestJ] });
  }
  waypoints.sort((a, b) => a.d - b.d);

  const trk = xml.getElementsByTagNameNS("*", "trk")[0] ?? xml.getElementsByTagNameNS("*", "rte")[0];
  const name =
    (trk && childText(trk, "name")) ||
    xml.getElementsByTagNameNS("*", "name")[0]?.textContent?.trim() ||
    fileName.replace(/\.gpx$/i, "");
  return {
    name,
    fileName,
    waypoints,
    step: STEP,
    ele: sm,
    grade,
    total,
    ascent,
    descent,
    maxGrade: Math.max(...grade),
  };
}

/** Text of a direct child element (not a nested one), trimmed. */
function childText(el: Element, tag: string): string {
  for (const c of el.children) if (c.localName === tag) return c.textContent?.trim() ?? "";
  return "";
}

export function haversine(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const R = 6371000;
  const r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r;
  const dLon = (b.lon - a.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Route grade (%) at `d` metres along the route. */
export function gradeAt(route: GpxRoute, d: number): number {
  const i = Math.min(Math.max(Math.round(d / route.step), 0), route.grade.length - 1);
  return route.grade[i];
}

export function describeRoute(route: GpxRoute): string {
  return (
    `${route.name}: ${(route.total / 1000).toFixed(2)} km, ` +
    `+${Math.round(route.ascent)} m / −${Math.round(route.descent)} m, max ${route.maxGrade.toFixed(1)}% grade`
  );
}
