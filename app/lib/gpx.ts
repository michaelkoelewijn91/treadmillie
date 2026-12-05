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
  /** the track itself, for maps and activity files: points with metres along the route */
  track: TrackPoint[];
}

export interface TrackPoint {
  lat: number;
  lon: number;
  /** metres along the route */
  d: number;
}

interface Point {
  lat: number;
  lon: number;
  ele: number;
}

const STEP = 10; // resample every 10 m
const SMOOTH = 4; // ±4 samples = ±40 m – GPS elevation is noisy
const GRADE_WINDOW = 2; // grade over a 40 m window
const WAYPOINT_MAX_OFFSET = 300; // ignore waypoints further than this from the track
const JUMP_MIN = 2; // m – a rise or drop at least this big…
const JUMP_GRADE = 0.5; // …that is steeper than 50% between two points is a data glitch
const JUMP_SPREAD = 50; // m – spread such a jump over at least this much of the route…
const JUMP_RAMP = 0.25; // …and so that it is never steeper than 25% on its own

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
  spreadJumps(raw, dist);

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
    track: raw.map((p, i) => ({ lat: p.lat, lon: p.lon, d: dist[i] })),
  };
}

/**
 * Course files (Garmin Connect ones in particular) often have elevation
 * steps: two points less than a metre apart that differ by 10–20 m, where
 * map segments were joined. Kept as they are, each one turns into a 50%+
 * spike after smoothing. Elevation looked up from a terrain model (the route
 * builder's, Komoot's and so on) has the same kind of steps, a bit less sharp:
 * 15–60 m over 20–70 m where a road crosses a bridge, a gorge or a steep
 * slope that the model only knows in 30–90 m squares. The height is usually
 * real, it's just bunched up in one spot: take each step steeper than
 * `JUMP_GRADE` out and add it back as an even ramp around it, at least
 * `JUMP_SPREAD` metres long and no steeper than `JUMP_RAMP`. The ramp is
 * kept as short as that allows, so the height stays where the file has it:
 * a longer one moves real climbing into the flatter stretches either side. A climb that
 * really is that steep for a while (a vertical kilometre) keeps its grade,
 * because its many small steps are spread back over the same stretch; only
 * pitches shorter than about 50 m get flattened. Changes `raw[].ele` in place.
 */
function spreadJumps(raw: Point[], dist: number[]): void {
  const jumps: { at: number; dz: number; over: number }[] = [];
  const base = [raw[0].ele];
  for (let i = 1; i < raw.length; i++) {
    let dz = raw[i].ele - raw[i - 1].ele;
    if (Math.abs(dz) >= JUMP_MIN && Math.abs(dz) > (dist[i] - dist[i - 1]) * JUMP_GRADE) {
      jumps.push({ at: (dist[i] + dist[i - 1]) / 2, dz, over: Math.max(JUMP_SPREAD, Math.abs(dz) / JUMP_RAMP) });
      dz = 0;
    }
    base.push(base[i - 1] + dz);
  }
  if (!jumps.length) return;
  raw.forEach((p, i) => {
    let e = base[i];
    for (const j of jumps) e += j.dz * Math.min(Math.max((dist[i] - j.at) / j.over + 0.5, 0), 1);
    p.ele = e;
  });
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

/** Real-world position `d` metres along the route, interpolated between track points. */
export function positionAt(route: GpxRoute, d: number): { lat: number; lon: number } {
  const tr = route.track;
  if (d <= 0) return { lat: tr[0].lat, lon: tr[0].lon };
  // binary search for the segment that holds d
  let lo = 0;
  let hi = tr.length - 1;
  if (d >= tr[hi].d) return { lat: tr[hi].lat, lon: tr[hi].lon };
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (tr[mid].d <= d) lo = mid;
    else hi = mid;
  }
  const a = tr[lo];
  const b = tr[hi];
  const t = b.d > a.d ? (d - a.d) / (b.d - a.d) : 0;
  return { lat: a.lat + t * (b.lat - a.lat), lon: a.lon + t * (b.lon - a.lon) };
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
