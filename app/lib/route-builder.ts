import type { RouteResponse, Surface } from "../../worker/route";
import { parseGpx, type GpxRoute } from "./gpx";
import { gpxFileName, toGpx } from "./gpx-write";

export type { Surface };

export interface BuiltRoute {
  name: string;
  fileName: string;
  /** the GPX text: what gets downloaded and loaded into the run setup */
  gpx: string;
  /** the same GPX parsed the way the run setup will see it */
  route: GpxRoute;
  points: RouteResponse["points"];
  askedM: number;
}

/** Loops already fetched this page load, by request: "Make it again" with nothing changed costs no routing calls. */
const loops = new Map<string, Promise<RouteResponse>>();

/** Ask the Worker for a loop and turn it into GPX. Throws with a readable message. */
export async function buildLoop(opts: {
  lat: number;
  lon: number;
  distanceM: number;
  surface: Surface;
  seed: number;
  place?: string;
}): Promise<BuiltRoute> {
  const req = { lat: opts.lat, lon: opts.lon, distanceM: opts.distanceM, surface: opts.surface, seed: opts.seed };
  const key = JSON.stringify(req);
  let pending = loops.get(key);
  if (!pending) {
    pending = fetchLoop(req);
    loops.set(key, pending);
    pending.catch(() => loops.delete(key)); // a failure can be tried again
  }
  const data = await pending;

  // name it after the length the run setup will measure, so the two always agree
  const measured = parseGpx(toGpx("", data.points), "route.gpx").total;
  const name = `${(measured / 1000).toFixed(1)} km loop${opts.place ? ` from ${opts.place}` : ""}`;
  const fileName = gpxFileName(name);
  const gpx = toGpx(name, data.points);
  return { name, fileName, gpx, route: parseGpx(gpx, fileName), points: data.points, askedM: opts.distanceM };
}

async function fetchLoop(req: { lat: number; lon: number; distanceM: number; surface: Surface; seed: number }) {
  let res: Response;
  try {
    res = await fetch("/api/route", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req),
    });
  } catch {
    throw new Error("Can't reach the server. Check your connection.");
  }
  const data = (await res.json().catch(() => null)) as (RouteResponse & { error?: string }) | null;
  if (!res.ok || !data?.points) throw new Error(data?.error ?? `The server answered ${res.status}.`);
  return data;
}

export interface Place {
  lat: number;
  lon: number;
  /** a short name for the route title, e.g. "Haarlem" */
  name: string;
}

/** Free-text place search with OpenStreetMap's Nominatim (no key; one request per search). */
export async function searchPlace(q: string): Promise<Place | null> {
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(q)}`;
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error("Place search isn't available right now.");
  const hits = (await res.json()) as { lat: string; lon: string; name?: string; display_name: string }[];
  const h = hits[0];
  if (!h) return null;
  return { lat: Number(h.lat), lon: Number(h.lon), name: h.name || h.display_name.split(",")[0] };
}

export function downloadGpx(r: BuiltRoute) {
  const url = URL.createObjectURL(new Blob([r.gpx], { type: "application/gpx+xml" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = r.fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
