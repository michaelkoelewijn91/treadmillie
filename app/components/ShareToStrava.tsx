import { useEffect, useState } from "react";
import { km } from "~/lib/format";
import type { GpxRoute } from "~/lib/gpx";
import {
  StravaApiError,
  activityUrl,
  connectStrava,
  disconnectStrava,
  shareRun,
  stravaStatus,
  type StravaStatus,
} from "~/lib/strava";
import type { Session } from "~/lib/trail-runner";
import { btn } from "./ui";

type Phase =
  | { kind: "idle" }
  | { kind: "busy"; msg: string }
  | { kind: "done"; activityId: string; duplicate: boolean }
  | { kind: "error"; msg: string };

/** Activity ids already shared this page load, per run, so the button doesn't come back after a re-render. */
const shared = new Map<string, string>();

/** "Share to Strava" on the recap: uploads the part of the route you ran as a Virtual Run. */
export function ShareToStrava({
  route,
  session,
  posM,
  title,
  description,
}: {
  route: GpxRoute;
  session: Session;
  posM: number;
  /** the activity's name and description, if not the plain route ones (a boss climb) */
  title?: string;
  description?: string;
}) {
  const externalId = `trailrunner-${session.startedAt}-${Math.round(session.startDist)}`;
  const [status, setStatus] = useState<StravaStatus | null>(null);
  const [phase, setPhase] = useState<Phase>(() => {
    const id = shared.get(externalId);
    return id ? { kind: "done", activityId: id, duplicate: false } : { kind: "idle" };
  });

  useEffect(() => {
    let live = true;
    stravaStatus()
      .then((s) => live && setStatus(s))
      .catch(() => live && setStatus({ configured: false, connected: false, athlete: null }));
    return () => {
      live = false;
    };
  }, []);

  if (!status?.configured) return null; // not set up on this server (or still checking)

  const finished = session.state === "finished";
  const ranM = Math.max(0, posM - session.startDist);
  const tooShort = session.samples.length < 2 || ranM < 10;

  const share = async () => {
    try {
      if (!status.connected) {
        setPhase({ kind: "busy", msg: "Waiting for Strava…" });
        await connectStrava(); // opens the popup: must stay the first await after the click
        setStatus(await stravaStatus());
      }
      const result = await shareRun(
        {
          route,
          samples: session.samples,
          startDist: session.startDist,
          elapsedS: session.elapsedS,
          kcal: session.kcal,
        },
        {
          name: title ?? route.name,
          description: description ?? describe(route, session, posM, finished),
          externalId,
        },
        (msg) => setPhase({ kind: "busy", msg }),
      );
      shared.set(externalId, result.activityId);
      setPhase({ kind: "done", ...result });
    } catch (err) {
      if (err instanceof StravaApiError && err.reconnect)
        setStatus((s) => (s ? { ...s, connected: false, athlete: null } : s));
      setPhase({ kind: "error", msg: err instanceof Error ? err.message : String(err) });
    }
  };

  const disconnect = async () => {
    await disconnectStrava();
    setStatus({ ...status, connected: false, athlete: null });
    setPhase({ kind: "idle" });
  };

  if (phase.kind === "done") {
    return (
      <div className="flex flex-[1_1_100%] flex-col items-center gap-1 rounded-2xl bg-raised px-4 py-3 text-center">
        <p className="text-[15px] font-bold">{phase.duplicate ? "Already on Strava" : "Shared to Strava"}</p>
        <a
          href={activityUrl(phase.activityId)}
          target="_blank"
          rel="noopener noreferrer"
          className="text-[15px] font-bold text-[#fc4c02] underline underline-offset-4"
        >
          View on Strava
        </a>
      </div>
    );
  }

  const busy = phase.kind === "busy";
  return (
    <div className="flex flex-[1_1_100%] flex-col gap-1.5">
      <button
        type="button"
        disabled={busy || tooShort}
        onClick={share}
        className={`${btn.strava} h-13.5 w-full text-base enabled:hover:brightness-110`}
      >
        {busy ? phase.msg : status.connected ? "Share to Strava" : "Connect Strava and share"}
      </button>
      {phase.kind === "error" && (
        <p role="alert" className="text-center text-sm text-warn">
          {phase.msg}
        </p>
      )}
      <p className="text-center text-xs text-mist">
        {tooShort
          ? "This run is too short to share."
          : `Uploads the ${km(ranM)} km you ran as a Virtual Run on the route's map.`}
        {status.connected && (
          <>
            {" "}
            {status.athlete ? `Connected as ${status.athlete}. ` : ""}
            <button type="button" onClick={disconnect} className="cursor-pointer underline underline-offset-2">
              Disconnect
            </button>
          </>
        )}
      </p>
    </div>
  );
}

function describe(route: GpxRoute, session: Session, posM: number, finished: boolean): string {
  const ranM = Math.max(0, posM - session.startDist);
  const part = finished && session.startDist === 0
    ? `the full ${km(route.total, 1)} km route`
    : `${km(session.startDist, 1)}–${km(posM, 1)} km of the ${km(route.total, 1)} km route${finished ? "" : " (stopped early)"}`;
  return `Virtual run on the treadmill with Trailrunner: ${km(ranM)} km, ${part}, +${Math.round(session.climbedM)} m climbed.`;
}
