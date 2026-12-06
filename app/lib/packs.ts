// Route packs: famous courses shipped with the app as ready-made GPX files
// (in public/packs/), split into legs you can run one at a time. A leg you
// pick is added to the route library like any GPX, so its runs and best time
// show up there and in the pack.
//
// The files are made by scripts/route-packs/ from OpenStreetMap trails and
// open terrain data; see the README there.

import { UTMB } from "./packs/utmb";
import { WSER } from "./packs/wser";

export interface PackRoute {
  /** file name in the pack's folder */
  file: string;
  /** the route library id of that file (routeId of its text) */
  id: string;
  km: number;
  gainM: number;
  lossM: number;
  /** 60 elevations along it, for the mini profile */
  profile: number[];
}

export interface PackLeg extends PackRoute {
  n: number;
  from: string;
  to: string;
  /** named cols and huts on the way */
  via: string[];
  maxEle: number;
}

export interface RoutePack {
  id: string;
  /** short name: "UTMB" */
  name: string;
  title: string;
  blurb: string;
  /** where its files are served */
  dir: string;
  /** data sources and licence, shown with the pack */
  credit: string;
  full: PackRoute;
  legs: PackLeg[];
}

export const PACKS: RoutePack[] = [UTMB, WSER];

export const legName = (pack: RoutePack, leg: PackLeg) => `${pack.name} ${leg.n}: ${leg.from} to ${leg.to}`;
export const fullName = (pack: RoutePack) => `${pack.name}: the full course`;

/** The GPX text of a pack route, from the app's own files. Throws with a readable message. */
export async function fetchPackGpx(pack: RoutePack, r: PackRoute): Promise<string> {
  let res: Response;
  try {
    res = await fetch(`${pack.dir}/${r.file}`);
  } catch {
    throw new Error("Couldn't load the route. Check your connection.");
  }
  if (!res.ok) throw new Error(`Couldn't load the route (${res.status}).`);
  return res.text();
}
