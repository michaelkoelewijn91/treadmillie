// /api/route: a loop of about the asked length from a start point, with
// elevation, from openrouteservice's round-trip routing. The API key stays
// here on the server; the browser only ever talks to /api/route.
//
// ORS round trips are approximate: ask for 10 km and you can get 8 or 12.
// So when the first answer is more than TOLERANCE off, ask again with the
// length scaled by how far off it was, and keep whichever came closest.

// api.openrouteservice.org was shut down in November 2026 (it answers 410 Gone);
// HeiGIT serves the same API, with the same keys, from api.heigit.org.
const ORS_URL = "https://api.heigit.org/openrouteservice/v2/directions";
const PROFILES = { trails: "foot-hiking", roads: "foot-walking" } as const;
const MIN_M = 1000;
const MAX_M = 100_000;
const TOLERANCE = 0.07;
const MAX_TRIES = 3;

export type Surface = keyof typeof PROFILES;

export interface RouteRequest {
  lat: number;
  lon: number;
  distanceM: number;
  surface: Surface;
  seed: number;
}

export interface RouteResponse {
  /** [lat, lon, elevation m] */
  points: [number, number, number][];
  distanceM: number;
  ascentM: number;
  descentM: number;
}

export class RouteError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

function parseRequest(body: unknown): RouteRequest {
  const b = (body ?? {}) as Record<string, unknown>;
  const lat = Number(b.lat);
  const lon = Number(b.lon);
  const distanceM = Number(b.distanceM);
  const seed = Math.abs(Math.trunc(Number(b.seed) || 0)) % 1000;
  const surface: Surface = b.surface === "roads" ? "roads" : "trails";
  if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lon) || Math.abs(lon) > 180)
    throw new RouteError("Pick a start point on the map.");
  if (!Number.isFinite(distanceM) || distanceM < MIN_M || distanceM > MAX_M)
    throw new RouteError(`Distance must be between ${MIN_M / 1000} and ${MAX_M / 1000} km.`);
  return { lat, lon, distanceM, surface, seed };
}

interface OrsFeature {
  geometry: { coordinates: [number, number, number?][] };
  properties: { summary?: { distance?: number }; ascent?: number; descent?: number };
}

async function orsRoundTrip(req: RouteRequest, lengthM: number, key: string): Promise<RouteResponse> {
  const res = await fetch(`${ORS_URL}/${PROFILES[req.surface]}/geojson`, {
    method: "POST",
    headers: {
      Authorization: key,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      coordinates: [[req.lon, req.lat]],
      // snap to a path up to 1 km away (the default is 350 m), so a click in a field still works
      radiuses: [1000],
      elevation: true,
      instructions: false,
      options: {
        round_trip: {
          length: Math.round(lengthM),
          // more turn points on long loops gives rounder, less out-and-back shapes
          points: lengthM > 15_000 ? 5 : lengthM > 6_000 ? 4 : 3,
          seed: req.seed,
        },
      },
    }),
  });
  const data = (await res.json().catch(() => null)) as {
    features?: OrsFeature[];
    error?: { message?: string } | string;
  } | null;

  if (!res.ok) {
    const msg = typeof data?.error === "string" ? data.error : data?.error?.message;
    if (res.status === 401 || res.status === 403) throw new RouteError("The routing service refused the API key.", 502);
    if (res.status === 429) throw new RouteError("Too many routes today. Try again later.", 429);
    if (res.status === 400 || res.status === 404)
      throw new RouteError(
        msg?.includes("routable point")
          ? "No paths near that point. Pick a spot on or near a road or trail."
          : (msg ?? "The routing service couldn't make a loop here."),
        422,
      );
    console.error("openrouteservice", res.status, JSON.stringify(data)?.slice(0, 500));
    throw new RouteError(`The routing service failed (${res.status}${msg ? `: ${msg}` : ""}).`, 502);
  }

  const f = data?.features?.[0];
  const coords = f?.geometry.coordinates ?? [];
  if (coords.length < 2) throw new RouteError("The routing service returned an empty route.", 502);
  if (coords.some((c) => typeof c[2] !== "number"))
    throw new RouteError("The route came back without elevation. Try another start point.", 502);

  return {
    points: coords.map(([lon, lat, ele]) => [round(lat, 6), round(lon, 6), round(ele!, 1)]),
    distanceM: Math.round(f!.properties.summary?.distance ?? 0),
    ascentM: Math.round(f!.properties.ascent ?? 0),
    descentM: Math.round(f!.properties.descent ?? 0),
  };
}

export async function generateRoute(body: unknown, key: string): Promise<RouteResponse> {
  const req = parseRequest(body);
  const off = (r: RouteResponse) => Math.abs(r.distanceM - req.distanceM) / req.distanceM;

  let best = await orsRoundTrip(req, req.distanceM, key);
  let ask = req.distanceM;
  for (let i = 1; i < MAX_TRIES && off(best) > TOLERANCE && best.distanceM > 0; i++) {
    ask = Math.min(Math.max(ask * (req.distanceM / best.distanceM), MIN_M / 2), MAX_M);
    const next = await orsRoundTrip(req, ask, key);
    if (off(next) < off(best)) best = next;
  }
  return best;
}

const round = (n: number, digits: number) => Math.round(n * 10 ** digits) / 10 ** digits;
