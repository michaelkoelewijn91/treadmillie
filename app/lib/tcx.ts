import { positionAt, type GpxRoute } from "./gpx";
import type { Sample } from "./trail-runner";

// Builds a Garmin TCX (Training Center Database v2) file from a run's samples,
// for uploading to Strava. Each sample becomes a trackpoint on the real route:
// position and elevation come from the GPX at the sample's route distance, so
// the activity shows on the map where the route is, and a run that stopped
// early (or was resumed part way) only covers the part actually run.
//
// Strava reads Time, Position, AltitudeMeters, DistanceMeters, HeartRateBpm
// and the TPX extension's Speed and RunCadence from each trackpoint, and only
// TotalTimeSeconds, DistanceMeters and Calories from the lap.
// https://developers.strava.com/docs/uploads/

export interface ActivityInput {
  route: GpxRoute;
  samples: Sample[];
  /** route metres where this run started */
  startDist: number;
  /** active (not paused) seconds */
  elapsedS: number;
  kcal: number | null;
}

/**
 * Strava's device name. "with barometer" in it tells Strava to keep the file's
 * elevation (the route's, smoothed) instead of replacing it from its own map.
 */
export const DEVICE_NAME = "Trailrunner with barometer";

/** Elevation (m) at `d` metres, linearly interpolated between the route's samples. */
export function elevationAt(route: GpxRoute, d: number): number {
  const x = Math.min(Math.max(d / route.step, 0), route.ele.length - 1);
  const i = Math.floor(x);
  const j = Math.min(i + 1, route.ele.length - 1);
  return route.ele[i] + (x - i) * (route.ele[j] - route.ele[i]);
}

/**
 * TCX RunCadence is strides per minute (one foot). Watches broadcast steps per
 * minute (both feet, ~150–190) over RSC, some sensors strides; a value this
 * high can only be steps, so halve it.
 */
export const strideCadence = (c: number) => Math.round(c >= 120 ? c / 2 : c);

/** Samples worth writing: in time order, one per wall-clock second at most. */
export function cleanSamples(samples: Sample[]): Sample[] {
  const out: Sample[] = [];
  for (const s of samples) {
    if (typeof s.at !== "number" || !Number.isFinite(s.d)) continue;
    const prev = out[out.length - 1];
    if (prev && Math.floor(s.at / 1000) <= Math.floor(prev.at / 1000)) continue;
    out.push(s);
  }
  return out;
}

const iso = (ms: number) => new Date(Math.floor(ms / 1000) * 1000).toISOString().replace(/\.000Z$/, "Z");

export function buildTcx({ route, samples, startDist, elapsedS, kcal }: ActivityInput): string {
  const pts = cleanSamples(samples);
  if (pts.length < 2) throw new Error("This run is too short to share.");
  const ranM = Math.max(0, pts[pts.length - 1].d - startDist);

  const trackpoints = pts
    .map((s) => {
      const { lat, lon } = positionAt(route, s.d);
      const lines = [
        `<Time>${iso(s.at)}</Time>`,
        `<Position><LatitudeDegrees>${lat.toFixed(7)}</LatitudeDegrees><LongitudeDegrees>${lon.toFixed(7)}</LongitudeDegrees></Position>`,
        `<AltitudeMeters>${elevationAt(route, s.d).toFixed(1)}</AltitudeMeters>`,
        `<DistanceMeters>${Math.max(0, s.d - startDist).toFixed(1)}</DistanceMeters>`,
      ];
      if (s.hr) lines.push(`<HeartRateBpm><Value>${Math.round(s.hr)}</Value></HeartRateBpm>`);
      const ext: string[] = [];
      if (s.speed !== undefined) ext.push(`<ns3:Speed>${(s.speed / 3.6).toFixed(3)}</ns3:Speed>`);
      if (s.cad) ext.push(`<ns3:RunCadence>${strideCadence(s.cad)}</ns3:RunCadence>`);
      if (ext.length) lines.push(`<Extensions><ns3:TPX>${ext.join("")}</ns3:TPX></Extensions>`);
      return `          <Trackpoint>${lines.join("")}</Trackpoint>`;
    })
    .join("\n");

  const start = iso(pts[0].at);
  return `<?xml version="1.0" encoding="UTF-8"?>
<TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2" xmlns:ns3="http://www.garmin.com/xmlschemas/ActivityExtension/v2" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2 http://www.garmin.com/xmlschemas/TrainingCenterDatabasev2.xsd">
  <Activities>
    <Activity Sport="Running">
      <Id>${start}</Id>
      <Lap StartTime="${start}">
        <TotalTimeSeconds>${Math.max(0, Math.round(elapsedS))}</TotalTimeSeconds>
        <DistanceMeters>${ranM.toFixed(1)}</DistanceMeters>
        <Calories>${Math.max(0, Math.round(kcal ?? 0))}</Calories>
        <Intensity>Active</Intensity>
        <TriggerMethod>Manual</TriggerMethod>
        <Track>
${trackpoints}
        </Track>
      </Lap>
      <Creator xsi:type="Device_t">
        <Name>${DEVICE_NAME}</Name>
        <UnitId>0</UnitId>
        <ProductID>0</ProductID>
        <Version><VersionMajor>1</VersionMajor><VersionMinor>0</VersionMinor></Version>
      </Creator>
    </Activity>
  </Activities>
</TrainingCenterDatabase>
`;
}
