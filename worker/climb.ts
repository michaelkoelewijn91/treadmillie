// /api/climb: a point-to-point route with elevation, for the built-in boss
// climbs. The app sends the climb's start, any via points and its top (from
// app/lib/bosses.ts); openrouteservice finds the road or trail between them
// and adds the elevation. The browser keeps the answer, so each climb is
// asked for once per device.

import { RouteError, type RouteResponse } from "./route";

const ORS_URL = "https://api.heigit.org/openrouteservice/v2/directions";
const PROFILES = ["cycling-road", "cycling-regular", "foot-hiking", "foot-walking"] as const;
const MAX_POINTS = 8;

export type ClimbProfile = (typeof PROFILES)[number];

export interface ClimbRequest {
  /** [lat, lon]: start, any via points, top */
  points: [number, number][];
  profile: ClimbProfile;
}

function parseRequest(body: unknown): ClimbRequest {
  const b = (body ?? {}) as Record<string, unknown>;
  const profile = PROFILES.find((p) => p === b.profile);
  if (!profile) throw new RouteError("Unknown routing profile.");
  const raw = Array.isArray(b.points) ? b.points : [];
  const points = raw.map((p) => (Array.isArray(p) ? [Number(p[0]), Number(p[1])] : [NaN, NaN]) as [number, number]);
  if (points.length < 2 || points.length > MAX_POINTS) throw new RouteError(`Send 2 to ${MAX_POINTS} points.`);
  if (points.some(([lat, lon]) => !Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lon) || Math.abs(lon) > 180))
    throw new RouteError("Bad coordinates.");
  return { points, profile };
}

export async function climbRoute(body: unknown, key: string): Promise<RouteResponse> {
  const req = parseRequest(body);
  const res = await fetch(`${ORS_URL}/${req.profile}/geojson`, {
    method: "POST",
    headers: { Authorization: key, "Content-Type": "application/json" },
    body: JSON.stringify({
      coordinates: req.points.map(([lat, lon]) => [lon, lat]),
      radiuses: req.points.map(() => 500),
      elevation: true,
      instructions: false,
    }),
  });
  const data = (await res.json().catch(() => null)) as {
    features?: {
      geometry: { coordinates: [number, number, number?][] };
      properties: { summary?: { distance?: number }; ascent?: number; descent?: number };
    }[];
    error?: { message?: string } | string;
  } | null;

  if (!res.ok) {
    const msg = typeof data?.error === "string" ? data.error : data?.error?.message;
    if (res.status === 401 || res.status === 403) throw new RouteError("The routing service refused the API key.", 502);
    if (res.status === 429) throw new RouteError("Too many routes today. Try again later.", 429);
    console.error("openrouteservice climb", res.status, JSON.stringify(data)?.slice(0, 500));
    throw new RouteError(`The routing service failed (${res.status}${msg ? `: ${msg}` : ""}).`, 502);
  }
  const f = data?.features?.[0];
  const coords = f?.geometry.coordinates ?? [];
  if (coords.length < 2 || coords.some((c) => typeof c[2] !== "number"))
    throw new RouteError("The routing service returned no usable climb.", 502);
  const round = (n: number, d: number) => Math.round(n * 10 ** d) / 10 ** d;
  return {
    points: coords.map(([lon, lat, ele]) => [round(lat, 6), round(lon, 6), round(ele!, 1)]),
    distanceM: Math.round(f!.properties.summary?.distance ?? 0),
    ascentM: Math.round(f!.properties.ascent ?? 0),
    descentM: Math.round(f!.properties.descent ?? 0),
  };
}
