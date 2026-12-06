import { useMemo, type ReactNode } from "react";
import { Confetti, CountUp } from "./motion";
import { hms, km, minSec } from "~/lib/format";
import { ascentBetween, eleAt, findClimbs, type Climb } from "~/lib/route-analysis";
import type { Sample, Snapshot, Inclinist } from "~/lib/inclinist";
import { PlayIcon } from "./icons";
import { KmAxis, ProfileChart } from "./ProfileChart";
import { StoppedScene, SunriseScene } from "./scenes";
import { anchorX } from "./RunView";
import { ShareToStrava } from "./ShareToStrava";
import { btn } from "./ui";
import { bossHealth } from "~/lib/bosses";
import { clock, RANK_STYLE, RankPill } from "./Boss";
import { MountainIcon } from "./icons";
import { usePartOfDay } from "./usePartOfDay";

const CLIMB_COLORS = ["bg-lime", "bg-flame", "bg-pink"];

/** Active seconds when the run first reached `d` metres, from the samples. */
function timeAt(samples: Sample[], d: number): number | null {
  const x = samples.find((p) => p.d >= d);
  return x ? x.t : null;
}

export function SummaryView({ s, runner }: { s: Snapshot; runner: Inclinist }) {
  const route = s.route!;
  const session = s.session!;
  const finished = session.state === "finished";
  const partOfDay = usePartOfDay();
  const pos = Math.min(s.routeDist, route.total);
  const ranM = pos - session.startDist;
  const climbs = useMemo(() => findClimbs(route), [route]);
  const leftM = route.total - pos;
  const leftUp = ascentBetween(route, pos, route.total);
  const ahead = climbs.filter((c) => c.endM > pos);
  const canResume = s.treadmillCanControl || s.watchConnected || session.debug;
  const boss = s.boss;
  const result = boss?.result ?? null;
  const share = boss ? bossShareText(s) : null;
  // confetti for a gold rank, a first win or a new best
  const celebrate =
    result?.kind === "defeated" &&
    (result.rank === "gold" || result.prevBestS === null || result.timeS < result.prevBestS);

  return (
    <div className="min-h-screen px-[clamp(16px,3vw,40px)] py-6.5">
      <div className="mx-auto flex max-w-[1360px] flex-col gap-5">
        <section
          className={`relative min-h-[340px] overflow-hidden rounded-[32px] p-10 ${finished ? "bg-dusk" : "bg-deep"}`}
        >
          {finished ? <SunriseScene /> : <StoppedScene />}
          {celebrate && <Confetti />}
          {boss ? (
            <BossHero s={s} />
          ) : (
          <div className="relative max-w-[660px]">
            <p className="text-base font-medium text-haze">
              {route.name} · {finished ? "finished" : "stopped early"}
            </p>
            <h1 className="mt-2.5 text-[clamp(44px,6vw,68px)] leading-[0.98] font-extrabold tracking-[-0.035em]">
              {finished ? (
                <>
                  You ran it to{" "}
                  <span className="text-sunrise">{partOfDay === "morning" ? "sunrise." : "the finish."}</span>
                </>
              ) : (
                <>
                  {km(pos, 1)} km in.
                  <br />
                  <span className="text-lime">Still a big {partOfDay === "night" ? "night" : "run"}.</span>
                </>
              )}
            </h1>
            <p className="mt-4 text-[19px] text-[#e4e6f7]">
              {finished
                ? `${km(ranM)} km and ${Math.round(session.climbedM)} m of climbing, all of it on the treadmill.`
                : `You covered ${Math.round((pos / route.total) * 100)}% of the route and ${
                    route.ascent > 0 ? Math.round((ascentBetween(route, 0, pos) / route.ascent) * 100) : 0
                  }% of the climbing. Your spot is saved, so you can pick it up later.`}
            </p>
          </div>
          )}
        </section>

        <section aria-label="Run recap" className="flex flex-col gap-3 rounded-[28px] bg-panel px-6 py-5.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[17px] font-bold">{finished ? "The route, and your heart" : "Where you got to"}</p>
            <div className="flex flex-wrap gap-4 text-[13px] text-haze">
              <Legend color="bg-lime">{finished ? "Elevation" : "Done"}</Legend>
              {!finished && <Legend color="bg-peri">Still to run</Legend>}
              {session.hrMax !== null && <Legend color="bg-pink">Heart rate</Legend>}
            </div>
          </div>
          <ProfileChart
            route={route}
            posM={finished ? undefined : pos}
            hr={session.samples}
            look="flat"
            fill={finished ? "var(--color-raised)" : "var(--color-hill)"}
            doneFill="var(--color-done)"
            padTop={40}
            padBottom={10}
            label={
              finished
                ? `Elevation${session.hrMax !== null ? " and heart rate" : ""} across the ${km(route.total, 1)} km route`
                : `Elevation profile; you stopped at ${km(pos, 1)} km of ${km(route.total, 1)} km`
            }
            className="h-[150px]"
          >
            {(geo) =>
              finished ? (
                session.hrMax !== null && (
                  <span className="absolute top-0 right-0 rounded-full bg-night px-2.5 py-0.5 text-xs font-semibold text-pink">
                    Max {session.hrMax} bpm
                  </span>
                )
              ) : (
                <>
                  <span
                    className="absolute top-0 bottom-0 w-0 border-l-[1.5px] border-dashed border-lime"
                    style={{ left: `${geo.left(pos)}%` }}
                  />
                  <div
                    className="absolute size-5.5 -translate-1/2 rounded-full border-5 border-panel bg-lime"
                    style={{ left: `${geo.left(pos)}%`, top: `${geo.top(eleAt(route, pos))}%` }}
                  />
                  <span
                    className="absolute top-0 rounded-full bg-lime px-3 py-1 text-xs font-bold whitespace-nowrap text-night"
                    style={{ left: `${geo.left(pos)}%`, transform: `translateX(${anchorX(geo.left(pos))})` }}
                  >
                    Stopped · {km(pos, 1)} km
                  </span>
                </>
              )
            }
          </ProfileChart>
          <KmAxis totalM={route.total} />
        </section>

        <div className="flex flex-wrap gap-5">
          <div className="grid min-w-0 flex-[2_1_640px] grid-cols-2 gap-4 md:grid-cols-3">
            <Tile label="Time" value={count(session.elapsedS, hms, 0)} valueClass="text-lime" />
            <Tile label="Distance" value={count(ranM, (n) => km(n), 1)} unit={finished ? "km" : `of ${km(route.total)} km`} />
            <Tile
              label="Climbed"
              value={count(session.climbedM, (n) => `+${Math.round(n)}`, 2)}
              unit={finished ? "m" : `of ${Math.round(route.ascent)} m`}
              valueClass="text-flame"
            />
            <Tile
              label="Avg pace"
              value={ranM > 50 ? count(session.elapsedS / (ranM / 1000), (n) => minSec(Math.round(n)), 3) : "–"}
              unit="/km"
            />
            <Tile
              label="Avg heart rate"
              value={session.hrAvg != null ? count(session.hrAvg, (n) => String(Math.round(n)), 4) : "–"}
              unit="bpm"
              valueClass="text-pink"
            />
            <Tile label="Energy" value={session.kcal != null ? count(session.kcal, (n) => String(Math.round(n)), 5) : "–"} unit="kcal" />
          </div>

          <section className="flex min-w-0 flex-[1_1_380px] flex-col gap-3 rounded-3xl bg-panel p-5.5">
            {finished ? (
              <>
                <p className="text-[17px] font-bold">Climbs</p>
                <ClimbList climbs={climbs} samples={session.samples} timed />
              </>
            ) : (
              <>
                <div className="flex items-baseline justify-between gap-3">
                  <p className="text-[17px] font-bold">Still out there</p>
                  <p className="text-sm text-mist">
                    {km(leftM)} km · +{Math.round(leftUp)} m
                  </p>
                </div>
                <ClimbList climbs={ahead} samples={session.samples} />
              </>
            )}
            <div className="mt-auto flex flex-wrap gap-2.5 pt-2">
              {!finished && !boss && (
                <button
                  type="button"
                  disabled={!canResume}
                  onClick={() => runner.startRun(pos)}
                  className={`${btn.primary} h-13.5 flex-[1_1_100%] text-base`}
                >
                  <PlayIcon size={16} />
                  Resume from {km(pos, 1)} km
                </button>
              )}
              {boss && !finished && result?.kind === "stopped" && result.checkpoint && (
                <button
                  type="button"
                  disabled={!canResume}
                  onClick={() => runner.startBossRun(true)}
                  className={`${btn.primary} h-13.5 flex-[1_1_100%] text-base`}
                >
                  <PlayIcon size={16} />
                  Resume from {result.checkpoint.name}
                </button>
              )}
              {boss && (
                <button
                  type="button"
                  disabled={!canResume}
                  onClick={() => runner.startBossRun(false)}
                  className={`${btn.outline} h-13.5 flex-[1_1_100%] text-base`}
                >
                  {finished ? "Rematch" : "Start again from the bottom"}
                </button>
              )}
              {session.debug ? (
                <p className="flex flex-[1_1_100%] items-center gap-2 text-sm text-mist">
                  <span className="rounded-full bg-flame px-2.5 py-0.5 text-xs font-bold text-night">DEBUG</span>
                  Simulated run: not saved, and not shareable to Strava.
                </p>
              ) : (
                <ShareToStrava
                  route={route}
                  session={session}
                  posM={pos}
                  title={share?.title}
                  description={share?.description}
                />
              )}
              <button
                type="button"
                onClick={runner.closeSummary}
                className={`${finished ? btn.primary : btn.outline} h-13.5 flex-[1_1_160px] text-base`}
              >
                {boss ? "Back to setup" : "Plan the next run"}
              </button>
            </div>
            {!finished && !canResume && (
              <p className="text-center text-sm text-mist">Reconnect the treadmill or watch to resume.</p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

function Legend({ color, children }: { color: string; children: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`h-1 w-4.5 rounded-sm ${color}`} />
      {children}
    </span>
  );
}

/** A recap number that counts up from zero, the tiles one after another. */
const count = (value: number, format: (n: number) => string, i: number) => (
  <CountUp value={value} format={format} from={0} ms={1300} delay={250 + i * 90} />
);

function Tile({
  label,
  value,
  unit,
  valueClass = "",
}: {
  label: string;
  value: ReactNode;
  unit?: string;
  valueClass?: string;
}) {
  return (
    <section className="rounded-3xl bg-panel px-5.5 py-5">
      <p className="text-sm text-mist">{label}</p>
      <p className={`mt-0.5 text-[clamp(30px,3vw,40px)] font-extrabold tracking-[-0.03em] ${valueClass}`}>
        {value}
        {unit && <span className="ml-1.5 text-[17px] font-medium tracking-normal text-mist">{unit}</span>}
      </p>
    </section>
  );
}

function ClimbList({ climbs, samples, timed }: { climbs: Climb[]; samples: Sample[]; timed?: boolean }) {
  if (!climbs.length) return <p className="text-[15px] text-haze">No big climbs on this route.</p>;
  return (
    <ul className="flex flex-col gap-3">
      {climbs.map((c, i) => {
        const t0 = timeAt(samples, c.startM);
        const t1 = timeAt(samples, c.endM);
        // only time a climb this run covered from its foot
        const t = t0 !== null && t1 !== null && samples[0]?.d <= c.startM + 20 ? t1 - t0 : null;
        return (
          <li key={c.startM} className="flex items-center gap-3 text-[15px]">
            <span className={`size-2.5 flex-none rounded-full ${CLIMB_COLORS[i % CLIMB_COLORS.length]}`} />
            <span className="flex-1">
              Climb {i + 1} · {km(c.startM, 1)}–{km(c.endM, 1)} km
            </span>
            <span className="font-bold">+{Math.round(c.gainM)} m</span>
            {timed && <span className="w-[70px] text-right text-mist">{t !== null ? hms(t) : "–"}</span>}
          </li>
        );
      })}
    </ul>
  );
}

/** The recap's hero for a boss fight: defeated with a rank, or still standing. */
function BossHero({ s }: { s: Snapshot }) {
  const boss = s.boss!;
  const route = s.route!;
  const { def, plan, result } = boss;
  const pos = Math.min(s.routeDist, route.total);
  if (result?.kind === "defeated") {
    const newBest = result.prevBestS === null || result.timeS < result.prevBestS;
    return (
      <div className="relative max-w-[720px]">
        <p className="flex items-center gap-2 text-base font-medium text-haze">
          <MountainIcon size={18} className="text-flame" />
          {def.name} · boss defeated
        </p>
        <h1 className="mt-2.5 text-[clamp(44px,6vw,68px)] leading-[0.98] font-extrabold tracking-[-0.035em]">
          {def.name} is down.
          <br />
          <span style={{ color: RANK_STYLE[result.rank].color }}>{RANK_STYLE[result.rank].label} rank.</span>
        </h1>
        <p className="mt-4 text-[19px] text-[#e4e6f7]">
          {clock(result.timeS)} to the top
          {boss.fromCheckpoint ? " (with a checkpoint stop)" : ""}.{" "}
          {result.rank === "gold"
            ? `You beat the pro ghost's ${clock(plan.ghostS)}.`
            : result.rank === "silver"
              ? `Under the ${clock(plan.silverS)} target. The ghost did ${clock(plan.ghostS)}.`
              : `Silver needs ${clock(plan.silverS)}, gold ${clock(plan.ghostS)}.`}{" "}
          {result.prevBestS === null
            ? "First time up."
            : newBest
              ? `New best, ${clock(result.prevBestS - result.timeS)} faster than before.`
              : `Your best is still ${clock(result.prevBestS)}.`}
        </p>
        <div className="mt-5 flex flex-wrap gap-2.5">
          <RankPill rank={result.rank} className="rank-drop shine px-3.5 py-1.5 text-sm" />
        </div>
      </div>
    );
  }
  const cp = result?.kind === "stopped" ? result.checkpoint : null;
  return (
    <div className="relative max-w-[720px]">
      <p className="flex items-center gap-2 text-base font-medium text-haze">
        <MountainIcon size={18} className="text-flame" />
        {def.name} · still standing
      </p>
      <h1 className="mt-2.5 text-[clamp(44px,6vw,68px)] leading-[0.98] font-extrabold tracking-[-0.035em]">
        {Math.round(bossHealth(route, pos) * 100)}% HP left.
        <br />
        <span className="text-lime">It's not over.</span>
      </h1>
      <p className="mt-4 text-[19px] text-[#e4e6f7]">
        {cp
          ? `Checkpoint saved at ${cp.name} (${km(cp.m, 1)} km, ${clock(cp.s)} on the clock). Pick the fight up from there, clock included.`
          : `You stopped at ${km(pos, 1)} km, before the first checkpoint, so the next fight starts at the bottom.`}
      </p>
    </div>
  );
}

function bossShareText(s: Snapshot): { title: string; description: string } {
  const boss = s.boss!;
  const r = boss.result;
  const title = `Boss climb: ${boss.def.name}`;
  if (r?.kind === "defeated")
    return {
      title,
      description: `Beat the ${boss.def.name} boss (from ${boss.def.from}) on the treadmill with Inclinist: ${clock(r.timeS)}, ${RANK_STYLE[r.rank].label.toLowerCase()} rank. ${km(s.route!.total, 1)} km, +${Math.round(s.route!.ascent)} m.`,
    };
  return {
    title,
    description: `Took on the ${boss.def.name} boss on the treadmill with Inclinist and got ${km(s.routeDist, 1)} km up. Rematch pending.`,
  };
}
