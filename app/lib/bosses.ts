// Boss climbs: famous real climbs grouped in "towers" (by region), each a
// ladder of bosses from easiest to hardest. A climb's road or trail comes from
// openrouteservice between the points below (see /api/climb), with its real
// elevation, and is kept on this device after the first time.
//
// Coordinates were checked against a terrain model: each start and top sits
// within a few tens of metres of the climb's known height.

import type { GpxRoute } from "./gpx";
import { ascentBetween } from "./route-analysis";

export type ClimbProfile = "cycling-road" | "cycling-regular" | "foot-hiking" | "foot-walking";

export interface Landmark {
  name: string;
  /** where it is: km from the start, or km before the top */
  atKm?: number;
  fromTopKm?: number;
  /** stopping after this point saves your progress here */
  checkpoint?: boolean;
}

export interface BossDef {
  id: string;
  name: string;
  /** where it starts, for the intro: "from Bédoin" */
  from: string;
  country: string;
  /** [lat, lon]: start, any via points, top */
  points: [number, number][];
  profile: ClimbProfile;
  /** the climb's published figures, to check the fetched route against */
  expect: { km: number; gainM: number };
  blurb: string;
  /** a famous time on it, for the intro. Almost always a bike time: for reference, not to beat. */
  record?: string;
  landmarks: Landmark[];
}

export interface Tower {
  id: string;
  name: string;
  blurb: string;
  /** easiest first */
  bosses: BossDef[];
}

// ---------- ranks ----------
//
// Bronze: reach the top. Silver: beat the target time. Gold: beat the pro ghost.
// Both times come from the climb's own grades with Minetti's energy cost of
// running uphill (J/kg/m), so a steep climb slows the ghost the way it slows
// you. Tune here: the flat speed each one would run on level ground.

/**
 * Extra time on both the silver target and the gold ghost: 1.25 gives 25%
 * more time than the runners below would need. Bronze (reach the top) doesn't change.
 */
export const RANK_TIME_ALLOWANCE = 1.25;
/** The pro ghost: a strong trail runner, 4:00/km on the flat, slowed by the allowance (12 km/h). */
export const GHOST_FLAT_KMH = 15 / RANK_TIME_ALLOWANCE;
/** Silver target: a solid club runner, 5:30/km on the flat, slowed by the allowance (8.7 km/h). */
export const SILVER_FLAT_KMH = 10.9 / RANK_TIME_ALLOWANCE;

export type Rank = "bronze" | "silver" | "gold";
export const RANKS: Rank[] = ["bronze", "silver", "gold"];

/** Minetti et al. (2002): metabolic cost of running at grade `i` (fraction), J/kg/m. */
function runCost(i: number): number {
  const g = Math.min(Math.max(i, -0.45), 0.45);
  return 155.4 * g ** 5 - 30.4 * g ** 4 - 43.3 * g ** 3 + 46.3 * g ** 2 + 19.5 * g + 3.6;
}

/** Speed (m/s) at grade `pct`% for someone who runs `flatKmh` on the flat at the same effort. */
export function speedOnGrade(flatKmh: number, pct: number): number {
  const v0 = flatKmh / 3.6;
  // downhill is cheaper, but nobody bombs a descent at 2× their flat speed
  return Math.min(v0 * (runCost(0) / runCost(pct / 100)), v0 * 1.2);
}

/** Cumulative seconds to reach each sample of the route at that effort. */
export function paceTable(route: GpxRoute, flatKmh: number): number[] {
  const t = [0];
  for (let i = 1; i < route.grade.length; i++) {
    const g = (route.grade[i - 1] + route.grade[i]) / 2;
    t.push(t[i - 1] + route.step / speedOnGrade(flatKmh, g));
  }
  // the last sample can be closer than one step to the finish
  const lastStep = route.total - (route.grade.length - 1) * route.step;
  t.push(t[t.length - 1] + Math.max(0, lastStep) / speedOnGrade(flatKmh, route.grade[route.grade.length - 1]));
  return t;
}

/** Seconds into the climb when a pace table reaches `d` metres. */
export function timeAtDist(route: GpxRoute, table: number[], d: number): number {
  const x = Math.min(Math.max(d, 0), route.total) / route.step;
  const i = Math.min(Math.floor(x), table.length - 2);
  return table[i] + (table[i + 1] - table[i]) * Math.min(x - i, 1);
}

/** Metres covered by a pace table after `s` seconds. */
export function distAtTime(route: GpxRoute, table: number[], s: number): number {
  if (s <= 0) return 0;
  if (s >= table[table.length - 1]) return route.total;
  let lo = 0;
  let hi = table.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (table[mid] <= s) lo = mid;
    else hi = mid;
  }
  const f = (s - table[lo]) / (table[hi] - table[lo] || 1);
  return Math.min((lo + f) * route.step, route.total);
}

export function rankFor(timeS: number, targets: { silverS: number; ghostS: number }): Rank {
  return timeS <= targets.ghostS ? "gold" : timeS <= targets.silverS ? "silver" : "bronze";
}

// ---------- attacks and checkpoints ----------

export interface Attack {
  startM: number;
  endM: number;
  /** average grade over the attack, % */
  grade: number;
}

/** The boss warns you this far ahead of an attack. */
export const ATTACK_WARNING_M = 400;

/**
 * The hardest stretches of the climb: the steepest 300 m windows that are
 * clearly steeper than the climb's average, grown while it stays steep.
 * One attack per ~3 km, at least one, at most five.
 */
export function findAttacks(route: GpxRoute): Attack[] {
  const n = route.grade.length;
  const win = Math.max(1, Math.round(Math.min(300, route.total / 4) / route.step));
  const avg = route.total > 0 ? ((route.ele[n - 1] - route.ele[0]) / route.total) * 100 : 0;
  const threshold = Math.max(avg * 1.2, avg + 1.5, 4);
  const want = Math.min(5, Math.max(1, Math.round(route.total / 3000)));
  const avgAt = (i: number) => {
    let s = 0;
    for (let k = i; k < i + win; k++) s += route.grade[k];
    return s / win;
  };
  const taken: boolean[] = new Array(n).fill(false);
  const out: Attack[] = [];
  while (out.length < want) {
    let best = -Infinity;
    let at = -1;
    for (let i = 0; i + win <= n; i++) {
      let free = true;
      for (let k = i; k < i + win && free; k++) if (taken[k]) free = false;
      if (!free) continue;
      const a = avgAt(i);
      if (a > best) {
        best = a;
        at = i;
      }
    }
    if (at < 0 || best < threshold) break;
    let a = at;
    let b = at + win - 1;
    while (a > 0 && !taken[a - 1] && route.grade[a - 1] >= threshold) a--;
    while (b < n - 1 && !taken[b + 1] && route.grade[b + 1] >= threshold) b++;
    // keep a gap between attacks
    for (let k = Math.max(0, a - win); k <= Math.min(n - 1, b + win); k++) taken[k] = true;
    let s = 0;
    for (let k = a; k <= b; k++) s += route.grade[k];
    out.push({ startM: a * route.step, endM: Math.min(b * route.step, route.total), grade: s / (b - a + 1) });
  }
  return out.sort((x, y) => x.startM - y.startM);
}

export interface PlacedLandmark {
  name: string;
  d: number;
  checkpoint: boolean;
}

/** Landmarks at their metres along the fetched route, in order, with the top added. */
export function placeLandmarks(def: BossDef, route: GpxRoute): PlacedLandmark[] {
  const out = def.landmarks
    .map((l) => ({
      name: l.name,
      d:
        l.atKm !== undefined
          ? l.atKm * 1000
          : l.fromTopKm !== undefined
            ? route.total - l.fromTopKm * 1000
            : route.total / 2,
      checkpoint: !!l.checkpoint,
    }))
    .filter((l) => l.d > 0 && l.d < route.total - 50)
    .sort((a, b) => a.d - b.d);
  if (!out.some((l) => l.checkpoint)) out.push({ name: "Halfway", d: route.total / 2, checkpoint: true });
  out.sort((a, b) => a.d - b.d);
  out.push({ name: "The top", d: route.total, checkpoint: false });
  return out;
}

/** Everything a boss fight needs, worked out once from the fetched route. */
export interface BossPlan {
  attacks: Attack[];
  landmarks: PlacedLandmark[];
  ghost: number[];
  silver: number[];
  ghostS: number;
  silverS: number;
  avgGrade: number;
}

export function planBoss(def: BossDef, route: GpxRoute): BossPlan {
  const ghost = paceTable(route, GHOST_FLAT_KMH);
  const silver = paceTable(route, SILVER_FLAT_KMH);
  const n = route.ele.length;
  return {
    attacks: findAttacks(route),
    landmarks: placeLandmarks(def, route),
    ghost,
    silver,
    ghostS: Math.round(ghost[ghost.length - 1]),
    silverS: Math.round(silver[silver.length - 1]),
    avgGrade: route.total > 0 ? ((route.ele[n - 1] - route.ele[0]) / route.total) * 100 : 0,
  };
}

/** Boss health, 1 → 0: the share of the climbing still ahead. */
export function bossHealth(route: GpxRoute, d: number): number {
  if (route.ascent <= 0) return 1 - d / route.total;
  return Math.max(0, 1 - ascentBetween(route, 0, d) / route.ascent);
}

/** Checks that a fetched route is the climb we asked for. Returns a problem, or null. */
export function checkClimb(def: BossDef, distanceM: number, gainM: number): string | null {
  const km = distanceM / 1000;
  if (km < def.expect.km * 0.6 || km > def.expect.km * 1.7)
    return `came out ${km.toFixed(1)} km long instead of about ${def.expect.km} km`;
  if (gainM < def.expect.gainM * 0.6 || gainM > def.expect.gainM * 1.6)
    return `climbs ${Math.round(gainM)} m instead of about ${def.expect.gainM} m`;
  return null;
}

// ---------- the towers ----------

export const TOWERS: Tower[] = [
  {
    id: "classics",
    name: "The Classics",
    blurb: "Short, savage hills from the spring races in the Netherlands and Belgium. Clear this tower to open the mountains.",
    bosses: [
      {
        id: "cauberg",
        name: "Cauberg",
        from: "Valkenburg",
        country: "Netherlands",
        points: [
          [50.8655, 5.8295],
          [50.8577, 5.8165],
        ],
        profile: "cycling-regular",
        expect: { km: 1.2, gainM: 69 },
        blurb: "The Amstel Gold Race's signature climb, out of Valkenburg past the caves and the casino.",
        landmarks: [
          { name: "Grendelpoort", atKm: 0.05 },
          { name: "Thermae 2000", atKm: 0.6, checkpoint: true },
        ],
      },
      {
        id: "muur",
        name: "Muur van Geraardsbergen",
        from: "Geraardsbergen",
        country: "Belgium",
        points: [
          [50.7733, 3.882],
          [50.7718, 3.8907],
        ],
        profile: "foot-walking",
        expect: { km: 1.1, gainM: 92 },
        blurb: "The Kapelmuur: cobbles, a wall of fans and the chapel on the Oudenberg at the top. Up to 20%.",
        landmarks: [
          { name: "Markt", atKm: 0.1 },
          { name: "The cobbles", atKm: 0.5, checkpoint: true },
          { name: "Chapel on the Oudenberg", fromTopKm: 0.05 },
        ],
      },
      {
        id: "huy",
        name: "Mur de Huy",
        from: "Huy",
        country: "Belgium",
        points: [
          [50.519, 5.2335],
          [50.5105, 5.2305],
        ],
        profile: "cycling-regular",
        expect: { km: 1.3, gainM: 128 },
        blurb: "The Flèche Wallonne finale up the Chemin des Chapelles. The bends near the top go past 20%.",
        landmarks: [
          { name: "Chemin des Chapelles", atKm: 0.45, checkpoint: true },
          { name: "The steep bends", fromTopKm: 0.4 },
          { name: "Chapelle de la Sarte", fromTopKm: 0.05 },
        ],
      },
      {
        id: "redoute",
        name: "Côte de La Redoute",
        from: "Remouchamps",
        country: "Belgium",
        points: [
          [50.4815, 5.7045],
          [50.491, 5.6925],
        ],
        profile: "cycling-regular",
        expect: { km: 2.0, gainM: 180 },
        blurb: "Liège–Bastogne–Liège's most famous wall, from the Amblève bridge up past the motorway.",
        landmarks: [
          { name: "Under the motorway", atKm: 0.4 },
          { name: "The painted road", atKm: 1.0, checkpoint: true },
          { name: "Sprimont monument", fromTopKm: 0.05 },
        ],
      },
    ],
  },
  {
    id: "alps",
    name: "French Alps & Provence",
    blurb: "The Tour de France's legends: long, steady and relentless.",
    bosses: [
      {
        id: "alpe-dhuez",
        name: "Alpe d'Huez",
        from: "Le Bourg-d'Oisans",
        country: "France",
        points: [
          [45.0557, 6.03],
          [45.092, 6.069],
        ],
        profile: "cycling-road",
        expect: { km: 13.8, gainM: 1071 },
        blurb: "21 numbered hairpins, each named after a stage winner. The first ramps are the steepest.",
        record: "Marco Pantani, 37:35 on a bike (Tour de France 1997)",
        landmarks: [
          { name: "Bend 21", atKm: 1.2 },
          { name: "La Garde (bend 16)", atKm: 4.0, checkpoint: true },
          { name: "Dutch Corner (bend 7)", atKm: 9.3, checkpoint: true },
          { name: "Huez village (bend 6)", atKm: 10.0 },
          { name: "Bend 1", fromTopKm: 1.6 },
        ],
      },
      {
        id: "galibier",
        name: "Col du Galibier",
        from: "Valloire",
        country: "France",
        points: [
          [45.165, 6.43],
          [45.0642, 6.4078],
        ],
        profile: "cycling-road",
        expect: { km: 18.1, gainM: 1245 },
        blurb: "Up the Valloirette valley to 2642 m. Gentle at first, then the air runs out above Plan Lachat.",
        landmarks: [
          { name: "Plan Lachat", atKm: 9.0, checkpoint: true },
          { name: "Henri Desgrange monument", fromTopKm: 1.0, checkpoint: true },
        ],
      },
      {
        id: "ventoux",
        name: "Mont Ventoux",
        from: "Bédoin",
        country: "France",
        points: [
          [44.1241, 5.178],
          [44.1739, 5.2789],
        ],
        profile: "cycling-road",
        expect: { km: 21.5, gainM: 1610 },
        blurb: "The Giant of Provence: a steep forest, then the bare white moonscape to the weather station.",
        record: "Iban Mayo, 55:51 on a bike (Dauphiné time trial 2004)",
        landmarks: [
          { name: "Saint-Estève bend", atKm: 5.8, checkpoint: true },
          { name: "Chalet Reynard", fromTopKm: 6.0, checkpoint: true },
          { name: "Tom Simpson memorial", fromTopKm: 1.4 },
        ],
      },
    ],
  },
  {
    id: "pyrenees",
    name: "Pyrenees",
    blurb: "The high passes between France and Spain.",
    bosses: [
      {
        id: "peyresourde",
        name: "Col de Peyresourde",
        from: "Bagnères-de-Luchon",
        country: "France",
        points: [
          [42.79, 0.594],
          [42.7972, 0.4425],
        ],
        profile: "cycling-road",
        expect: { km: 15.2, gainM: 939 },
        blurb: "Out of the spa town of Luchon through the villages to the crepe stand at the top.",
        landmarks: [
          { name: "Saint-Aventin", atKm: 5.0, checkpoint: true },
          { name: "The last ramps", fromTopKm: 3.0, checkpoint: true },
        ],
      },
      {
        id: "aubisque",
        name: "Col d'Aubisque",
        from: "Laruns",
        country: "France",
        points: [
          [42.988, -0.425],
          [42.9767, -0.3394],
        ],
        profile: "cycling-road",
        expect: { km: 16.6, gainM: 1190 },
        blurb: "Through Eaux-Bonnes and the ski station of Gourette to the giant bikes at the col.",
        landmarks: [
          { name: "Eaux-Bonnes", atKm: 4.5, checkpoint: true },
          { name: "Gourette", fromTopKm: 4.2, checkpoint: true },
        ],
      },
      {
        id: "tourmalet",
        name: "Col du Tourmalet",
        from: "Luz-Saint-Sauveur",
        country: "France",
        points: [
          [42.873, -0.003],
          [42.9087, 0.1453],
        ],
        profile: "cycling-road",
        expect: { km: 19.0, gainM: 1404 },
        blurb: "The most climbed pass in Tour history, 2115 m. The statue of Le Géant waits at the top.",
        landmarks: [
          { name: "Barèges", atKm: 7.5, checkpoint: true },
          { name: "Super-Barèges", fromTopKm: 6.0, checkpoint: true },
          { name: "Le Géant", fromTopKm: 0.05 },
        ],
      },
    ],
  },
  {
    id: "dolomites",
    name: "Dolomites & Italian Alps",
    blurb: "Giro d'Italia country: pale rock towers and the steepest road in Europe.",
    bosses: [
      {
        id: "tre-cime",
        name: "Tre Cime di Lavaredo",
        from: "Misurina",
        country: "Italy",
        points: [
          [46.582, 12.252],
          [46.6125, 12.2958],
        ],
        profile: "cycling-road",
        expect: { km: 7.2, gainM: 560 },
        blurb: "Past Lago d'Antorno to the Rifugio Auronzo, right under the three peaks. The last 4 km are brutal.",
        landmarks: [
          { name: "Lago d'Antorno", atKm: 1.7, checkpoint: true },
          { name: "Toll gate", atKm: 3.0, checkpoint: true },
          { name: "Rifugio Auronzo", fromTopKm: 0.05 },
        ],
      },
      {
        id: "giau",
        name: "Passo Giau",
        from: "Selva di Cadore",
        country: "Italy",
        points: [
          [46.4495, 12.0365],
          [46.4834, 12.0544],
        ],
        profile: "cycling-road",
        expect: { km: 9.9, gainM: 922 },
        blurb: "29 hairpins at a steady 9% to 2236 m, with the Dolomites all around.",
        landmarks: [
          { name: "Into the hairpins", atKm: 3.0, checkpoint: true },
          { name: "Above the trees", fromTopKm: 3.0, checkpoint: true },
        ],
      },
      {
        id: "zoncolan",
        name: "Monte Zoncolan",
        from: "Ovaro",
        country: "Italy",
        points: [
          [46.483, 12.867],
          [46.5001, 12.9277],
        ],
        profile: "cycling-regular",
        expect: { km: 10.1, gainM: 1210 },
        blurb: "The Kaiser: after Liariis it barely drops under 15% for 6 km, then the tunnels to the top.",
        landmarks: [
          { name: "Liariis", atKm: 1.8, checkpoint: true },
          { name: "The wall", atKm: 4.0, checkpoint: true },
          { name: "The tunnels", fromTopKm: 1.0 },
        ],
      },
      {
        id: "stelvio",
        name: "Passo dello Stelvio",
        from: "Prato allo Stelvio",
        country: "Italy",
        points: [
          [46.619, 10.59],
          [46.553, 10.51],
          [46.5286, 10.453],
        ],
        profile: "cycling-road",
        expect: { km: 24.3, gainM: 1808 },
        blurb: "48 numbered hairpins to 2757 m, the highest paved pass in the Eastern Alps.",
        landmarks: [
          { name: "Gomagoi", atKm: 5.5 },
          { name: "Trafoi", atKm: 10.5, checkpoint: true },
          { name: "Franzenshöhe", fromTopKm: 6.5, checkpoint: true },
        ],
      },
    ],
  },
  {
    id: "sky",
    name: "Skyrunning",
    blurb: "Trail and vertical-kilometre classics. Steeper than any road.",
    bosses: [
      {
        id: "chamonix-vk",
        name: "Vertical KM Chamonix",
        from: "Chamonix",
        country: "France",
        points: [
          [45.923, 6.869],
          [45.9358, 6.852],
        ],
        profile: "foot-hiking",
        expect: { km: 3.8, gainM: 1000 },
        blurb: "1000 m straight up the forest from the church in Chamonix to Planpraz, facing Mont Blanc.",
        landmarks: [
          { name: "Out of the trees", fromTopKm: 1.5, checkpoint: true },
          { name: "Planpraz", fromTopKm: 0.05 },
        ],
      },
      {
        id: "zegama",
        name: "Zegama to Aizkorri",
        from: "Zegama",
        country: "Spain",
        points: [
          [43.0105, -2.287],
          [42.959, -2.33],
        ],
        profile: "foot-hiking",
        expect: { km: 9, gainM: 1150 },
        blurb: "The Basque skyrace's big climb, through beech forest and the Sancti Spiritu chapel to the summit ridge.",
        landmarks: [
          { name: "Into the forest", atKm: 3.0, checkpoint: true },
          { name: "Sancti Spiritu", fromTopKm: 2.0, checkpoint: true },
        ],
      },
      {
        id: "fully-vk",
        name: "Vertical KM Fully",
        from: "Fully",
        country: "Switzerland",
        points: [
          [46.139, 7.113],
          [46.154, 7.0985],
        ],
        profile: "foot-hiking",
        expect: { km: 1.9, gainM: 1000 },
        blurb: "The world's steepest VK: up the old funicular line above the vineyards, over 50% at its worst.",
        landmarks: [{ name: "Halfway sleepers", atKm: 0.9, checkpoint: true }],
      },
    ],
  },
];

export const ALL_BOSSES: BossDef[] = TOWERS.flatMap((t) => t.bosses);
export const bossById = (id: string) => ALL_BOSSES.find((b) => b.id === id) ?? null;
export const towerOf = (id: string) => TOWERS.find((t) => t.bosses.some((b) => b.id === id)) ?? null;

/** A version of a climb's points: when they change, the kept route is fetched again. */
export const bossVersion = (b: BossDef) => `${b.profile}|${b.points.map((p) => p.join(",")).join(";")}`;

/**
 * What's open: the Classics from the start, a floor once the floor below it is
 * beaten, and the other towers once the Classics are cleared.
 */
export function isUnlocked(id: string, defeated: (id: string) => boolean): boolean {
  const tower = towerOf(id);
  if (!tower) return false;
  if (tower.id !== TOWERS[0].id && !TOWERS[0].bosses.every((b) => defeated(b.id))) return false;
  const i = tower.bosses.findIndex((b) => b.id === id);
  return i === 0 || defeated(tower.bosses[i - 1].id);
}
