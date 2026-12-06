import { useEffect, useRef, useState, type ReactNode } from "react";
import { useLinger } from "./motion";
import {
  ATTACK_WARNING_M,
  bossHealth,
  distAtTime,
  isUnlocked,
  timeAtDist,
  TOWERS,
  type BossDef,
  type Rank,
  type Tower,
} from "~/lib/bosses";
import { bestAttempt, bestRank, isDefeated, listBossRecords, onBossChange, type BossRecord } from "~/lib/boss-store";
import { hms, km, minSec, shortDist } from "~/lib/format";
import type { Snapshot, Inclinist } from "~/lib/inclinist";
import { ArrowLeftIcon, BoltIcon, CloseIcon, FlagIcon, LockIcon, MountainIcon } from "./icons";
import { KmAxis, ProfileChart } from "./ProfileChart";
import { clampPct } from "./SetupView";
import { btn } from "./ui";

export const RANK_STYLE: Record<Rank, { label: string; color: string; what: string }> = {
  bronze: { label: "Bronze", color: "#e5a06a", what: "Reach the top" },
  silver: { label: "Silver", color: "#d9deef", what: "Beat the target time" },
  gold: { label: "Gold", color: "#ffd34d", what: "Beat the pro ghost" },
};

export function RankPill({ rank, className = "" }: { rank: Rank; className?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold text-night ${className}`}
      style={{ background: RANK_STYLE[rank].color }}
    >
      {RANK_STYLE[rank].label}
    </span>
  );
}

/** Every climb's progress, kept fresh. Null while loading. */
function useBossRecords() {
  const [records, setRecords] = useState<Map<string, BossRecord> | null>(null);
  useEffect(() => {
    let live = true;
    const load = () =>
      listBossRecords().then(
        (r) => live && setRecords(r),
        () => live && setRecords(new Map()),
      );
    void load();
    const off = onBossChange(() => void load());
    return () => {
      live = false;
      off();
    };
  }, []);
  return records;
}

/** 512 → "8:32", 4368 → "1:12:48" */
export const clock = (s: number) => (Math.abs(s) < 3600 ? minSec(Math.max(0, Math.round(s))) : hms(s));

const avgGrade = (b: BossDef) => (b.expect.gainM / (b.expect.km * 1000)) * 100;

// ---------- the towers modal ----------

/** "Boss climbs" on the setup screen, and the modal with the towers. */
export function BossTowersButton({ runner, s, className }: { runner: Inclinist; s: Snapshot; className: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const shown = useLinger(open);
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className}>
        <MountainIcon size={16} />
        Boss climbs
      </button>
      <dialog
        ref={dialog}
        onClose={() => setOpen(false)}
        aria-labelledby="towers-title"
        className="m-auto max-h-[min(860px,calc(100dvh-32px))] w-[min(1040px,calc(100vw-32px))] rounded-[28px] bg-panel p-0 text-white modal"
      >
        {shown && <TowersPanel runner={runner} s={s} onClose={() => setOpen(false)} />}
      </dialog>
    </>
  );
}

function TowersPanel({ runner, s, onClose }: { runner: Inclinist; s: Snapshot; onClose: () => void }) {
  const records = useBossRecords();
  const [picked, setPicked] = useState<BossDef | null>(null);
  const defeated = (id: string) => isDefeated(records?.get(id));
  const beaten = TOWERS.flatMap((t) => t.bosses).filter((b) => defeated(b.id)).length;
  const total = TOWERS.reduce((n, t) => n + t.bosses.length, 0);

  return (
    <div className="flex max-h-[inherit] flex-col gap-4 p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          {picked && (
            <button
              type="button"
              onClick={() => setPicked(null)}
              aria-label="Back to the towers"
              className="flex size-10 flex-none cursor-pointer items-center justify-center rounded-full bg-raised text-haze hover:text-white"
            >
              <ArrowLeftIcon size={18} />
            </button>
          )}
          <div>
            <h2 id="towers-title" className="text-2xl font-extrabold tracking-[-0.02em]">
              {picked ? picked.name : "Boss climbs"}
              {!picked && (
                <span className="ml-2 text-base font-semibold text-mist">
                  {beaten} of {total} beaten
                </span>
              )}
            </h2>
            <p className="mt-1 text-sm text-haze">
              {picked
                ? `${picked.country} · from ${picked.from}`
                : "Real climbs, real elevation. Reach the top to beat a boss and open the next floor."}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="flex size-10 flex-none cursor-pointer items-center justify-center rounded-full bg-raised text-haze hover:text-white"
        >
          <CloseIcon size={18} />
        </button>
      </div>

      {picked ? (
        <BossDetail
          def={picked}
          record={records?.get(picked.id) ?? null}
          loading={s.bossLoading === picked.id}
          busy={!!s.session && (s.session.state === "running" || s.session.state === "paused")}
          loaded={s.boss?.def.id === picked.id}
          onFight={() => {
            void runner.loadBoss(picked);
            onClose();
          }}
        />
      ) : (
        <div className="-mx-1 grid min-h-0 grid-cols-1 gap-4 overflow-y-auto px-1 py-1 md:grid-cols-2 lg:grid-cols-3">
          {TOWERS.map((t) => (
            <TowerCard
              key={t.id}
              tower={t}
              records={records}
              defeated={defeated}
              loadedId={s.boss?.def.id ?? null}
              onPick={setPicked}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function TowerCard(p: {
  tower: Tower;
  records: Map<string, BossRecord> | null;
  defeated: (id: string) => boolean;
  loadedId: string | null;
  onPick: (b: BossDef) => void;
}) {
  const { tower } = p;
  const cleared = tower.bosses.every((b) => p.defeated(b.id));
  // the hardest floor on top, like a tower
  const floors = [...tower.bosses].reverse();
  return (
    <section className="flex flex-col gap-2.5 rounded-3xl bg-raised p-4">
      <div>
        <p className="flex items-center gap-2 text-[17px] font-bold">
          {tower.name}
          {cleared && <span className="rounded-full bg-lime px-2 py-0.5 text-[11px] font-bold text-night">Cleared</span>}
        </p>
        <p className="mt-0.5 text-[13px] leading-snug text-mist">{tower.blurb}</p>
      </div>
      <ol className="flex flex-col gap-1.5">
        {floors.map((b) => {
          const floor = tower.bosses.indexOf(b) + 1;
          const open = isUnlocked(b.id, p.defeated);
          const rec = p.records?.get(b.id);
          const best = bestAttempt(rec);
          const rank = bestRank(rec);
          return (
            <li key={b.id}>
              <button
                type="button"
                disabled={!open}
                onClick={() => p.onPick(b)}
                aria-label={`Floor ${floor}: ${b.name}${open ? "" : " (locked)"}`}
                className={`flex w-full items-center gap-3 rounded-2xl bg-panel px-3 py-2.5 text-left enabled:cursor-pointer enabled:hover:bg-panel-hi disabled:opacity-55 ${p.loadedId === b.id ? "outline-2 outline-lime" : ""}`}
              >
                <span className="flex size-8 flex-none items-center justify-center rounded-xl bg-night text-[13px] font-bold text-haze">
                  {open ? floor : <LockIcon size={14} />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] leading-snug font-bold">{b.name}</span>
                  <span className="block text-[12px] text-mist">
                    {b.expect.km} km · +{b.expect.gainM} m · {avgGrade(b).toFixed(1)}%
                    {best && ` · best ${clock(best.timeS)}`}
                    {!best && rec?.checkpoint && ` · checkpoint saved`}
                  </span>
                </span>
                {rank && <RankPill rank={rank} />}
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function BossDetail(p: {
  def: BossDef;
  record: BossRecord | null;
  loading: boolean;
  busy: boolean;
  loaded: boolean;
  onFight: () => void;
}) {
  const { def, record } = p;
  const best = bestAttempt(record);
  const rank = bestRank(record);
  return (
    <div className="flex min-h-0 flex-col gap-4 overflow-y-auto">
      <p className="text-[15px] leading-relaxed text-haze">{def.blurb}</p>
      <div className="flex flex-wrap gap-2.5">
        <Fact label="Distance" value={`${def.expect.km} km`} />
        <Fact label="Climbing" value={`+${def.expect.gainM} m`} />
        <Fact label="Average" value={`${avgGrade(def).toFixed(1)}%`} />
        {best && <Fact label="Your best" value={clock(best.timeS)} extra={rank && <RankPill rank={rank} />} />}
      </div>
      {def.record && (
        <p className="rounded-2xl bg-raised px-4 py-3 text-sm text-haze">
          <strong className="font-bold text-white">Famous time:</strong> {def.record}. That's a bike record, just for
          scale: your gold ghost is a strong trail runner.
        </p>
      )}
      <div>
        <p className="mb-2 text-sm font-bold">Landmarks</p>
        <ul className="flex flex-wrap gap-2">
          {def.landmarks.map((l) => (
            <li key={l.name} className="rounded-full bg-raised px-3 py-1.5 text-[13px] text-haze">
              {l.checkpoint && <FlagIcon size={12} className="mr-1 inline text-lime" />}
              {l.name}
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-mist">
          <FlagIcon size={11} className="mr-1 inline text-lime" />
          Checkpoint: stop after it and you can pick the fight up from there, clock included.
        </p>
      </div>
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {(["bronze", "silver", "gold"] as Rank[]).map((r) => (
          <li key={r} className="flex items-center gap-2 rounded-2xl bg-raised px-3.5 py-3 text-sm text-haze">
            <RankPill rank={r} />
            {RANK_STYLE[r].what}
          </li>
        ))}
      </ul>
      <p className="-mt-2 text-xs text-mist">
        The target time and the ghost are worked out from this climb's real grades once it's loaded.
      </p>
      {record?.checkpoint && (
        <p className="text-sm text-haze">
          Checkpoint saved at <strong className="font-bold text-white">{record.checkpoint.name}</strong> (
          {km(record.checkpoint.m, 1)} km, {clock(record.checkpoint.s)} on the clock).
        </p>
      )}
      <button
        type="button"
        disabled={p.loading || p.busy}
        onClick={p.onFight}
        className={`${btn.primary} h-14 text-base`}
      >
        <MountainIcon size={18} />
        {p.loading ? "Fetching the climb…" : p.loaded ? "Back to the fight" : best ? "Rematch" : "Take on the boss"}
      </button>
    </div>
  );
}

function Fact({ label, value, extra }: { label: string; value: string; extra?: ReactNode }) {
  return (
    <span className="flex items-center gap-2 rounded-2xl bg-night px-3.5 py-2.5 text-sm text-mist">
      {label} <strong className="font-bold text-white">{value}</strong>
      {extra}
    </span>
  );
}

// ---------- setup: the boss intro card ----------

export function BossIntroCard({ s, runner }: { s: Snapshot; runner: Inclinist }) {
  const boss = s.boss!;
  const route = s.route!;
  const { def, plan, record } = boss;
  const best = bestAttempt(record);
  const rank = bestRank(record);
  const top = route.ele[route.ele.length - 1];
  return (
    <div className="flex flex-col gap-3.5 rounded-3xl bg-panel p-5.5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-[17px] font-bold">
            <MountainIcon size={18} className="text-flame" />
            Boss: {def.name}
            {rank && <RankPill rank={rank} />}
          </p>
          <p className="mt-0.5 text-sm text-mist">
            From {def.from} · {km(route.total, 1)} km · +{Math.round(route.ascent)} m · {plan.avgGrade.toFixed(1)}%
            average · max {Math.round(route.maxGrade)}%
          </p>
        </div>
        <button type="button" onClick={runner.leaveBoss} className={`${btn.outline} h-10 px-4 text-[13px]`}>
          Leave boss
        </button>
      </div>
      <ProfileChart
        route={route}
        look="flat"
        fill="var(--color-track)"
        padTop={46}
        padBottom={10}
        label={`${def.name} profile, ${plan.attacks.length} attack${plan.attacks.length === 1 ? "" : "s"} marked`}
        className="h-[150px] overflow-hidden rounded-2xl bg-raised"
      >
        {(geo) => (
          <>
            {plan.attacks.map((a) => (
              <span
                key={a.startM}
                className="absolute top-0 bottom-0 bg-flame/20"
                style={{ left: `${geo.left(a.startM)}%`, width: `${geo.left(a.endM) - geo.left(a.startM)}%` }}
                title={`Attack: ${Math.round(a.grade)}% for ${shortDist(a.endM - a.startM)}`}
              >
                <span className="absolute top-1 left-1/2 -translate-x-1/2 rounded-full bg-flame px-1.5 text-[11px] font-bold whitespace-nowrap text-night">
                  {Math.round(a.grade)}%
                </span>
              </span>
            ))}
            {plan.landmarks
              .filter((l) => l.checkpoint)
              .map((l) => (
                <span
                  key={l.name}
                  className="absolute bottom-0 h-full w-0 border-l border-dashed border-lime/70"
                  style={{ left: `${geo.left(l.d)}%` }}
                  title={`Checkpoint: ${l.name}`}
                />
              ))}
            <span
              className="absolute -translate-x-full -translate-y-[130%] pr-1 text-xs font-semibold whitespace-nowrap"
              style={{ left: `${clampPct(geo.left(route.total))}%`, top: `${geo.top(top)}%` }}
            >
              ▲ {Math.round(top)} m
            </span>
          </>
        )}
      </ProfileChart>
      <KmAxis totalM={route.total} className="-mt-1.5" />
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <Target rank="bronze" value="Reach the top" />
        <Target rank="silver" value={`Under ${clock(plan.silverS)}`} />
        <Target rank="gold" value={`Beat the ghost: ${clock(plan.ghostS)}`} />
      </div>
      <p className="text-xs leading-snug text-mist">
        {plan.attacks.length} attack{plan.attacks.length === 1 ? "" : "s"} (the steepest stretches, in flame) with a
        warning {ATTACK_WARNING_M} m before each. Checkpoints:{" "}
        {plan.landmarks
          .filter((l) => l.checkpoint)
          .map((l) => `${l.name} (${km(l.d, 1)} km)`)
          .join(", ")}
        .{best ? ` Your best: ${clock(best.timeS)}.` : ""}
        {def.record ? ` Famous time: ${def.record}.` : ""}
      </p>
    </div>
  );
}

function Target({ rank, value }: { rank: Rank; value: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-2xl bg-raised px-3.5 py-2.5">
      <RankPill rank={rank} className="self-start" />
      <span className="text-sm font-bold">{value}</span>
    </div>
  );
}

// ---------- run: the boss bar ----------

/** Live numbers for the boss strip on the run screen. */
function bossLive(s: Snapshot) {
  const boss = s.boss!;
  const route = s.route!;
  const { plan } = boss;
  const pos = s.routeDist;
  const t = boss.carriedS + s.session!.elapsedS;
  const ghostM = distAtTime(route, plan.ghost, t);
  const attack =
    plan.attacks.find((a) => pos >= a.startM && pos < a.endM) ??
    plan.attacks.find((a) => a.startM > pos && a.startM - pos <= ATTACK_WARNING_M);
  return {
    name: boss.def.name,
    pos,
    t,
    hp: bossHealth(route, pos),
    ghostBehindS: Math.round(t - timeAtDist(route, plan.ghost, pos)),
    silverBehindS: Math.round(t - timeAtDist(route, plan.silver, pos)),
    ghostAheadM: Math.max(0, ghostM - pos),
    attack,
    inAttack: !!attack && pos >= attack.startM,
    nextCp: plan.landmarks.find((l) => l.checkpoint && l.d > pos),
    nextMark: plan.landmarks.find((l) => l.d > pos + 5),
  };
}

/** The boss's name, health and time, and any attack warning: laid over the top of the run map. */
export function BossHud({ s, besideSwitch = true }: { s: Snapshot; besideSwitch?: boolean }) {
  const b = bossLive(s);
  const { attack, pos } = b;
  const hpFlash = useDrop(Math.ceil(b.hp * 10));
  const survived = useSurvived(b.inAttack, attack?.startM);
  return (
    <section aria-label="Boss" className={`flex flex-col gap-2 ${besideSwitch ? "" : "w-full items-center"}`}>
      {/* on the stacked layout it stops short of the map's view switch in the top right */}
      <div
        // shakes once when an attack starts
        key={b.inAttack ? `attack-${attack!.startM}` : "calm"}
        className={`flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-2xl bg-night/80 px-4 py-2.5 backdrop-blur-sm ${b.inAttack ? "shake" : ""} ${
          besideSwitch ? "mr-[200px] sm:mr-[206px]" : "w-full"
        }`}
      >
        <p className="flex min-w-0 items-center gap-2 text-[15px] font-extrabold sm:text-base">
          <MountainIcon size={17} className="shrink-0 text-flame" />
          <span className="truncate">{b.name}</span>
        </p>
        <div
          className="order-last h-3 w-full overflow-hidden rounded-full bg-track sm:order-none sm:h-3.5 sm:w-auto sm:min-w-[120px] sm:flex-1"
          role="meter"
          aria-label="Boss health"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(b.hp * 100)}
        >
          <div className="relative h-full">
            {/* the lost health lingers in white for a moment, then drains away, like a game's health bar */}
            <div
              className="absolute inset-y-0 left-0 rounded-full bg-white/60 transition-[width] delay-700 duration-700 ease-in"
              style={{ width: `${b.hp * 100}%` }}
            />
            <div
              className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-flame to-pink transition-[width] duration-700"
              style={{ width: `${b.hp * 100}%` }}
            />
            {hpFlash > 0 && (
              <div
                key={hpFlash}
                className="hp-flash absolute inset-y-0 left-0 rounded-full bg-white"
                style={{ width: `${b.hp * 100}%` }}
              />
            )}
          </div>
        </div>
        <span className="ml-auto text-[13px] font-bold whitespace-nowrap text-haze sm:ml-0 sm:text-sm">
          {Math.round(b.hp * 100)}%<span className="hidden sm:inline"> HP</span>
        </span>
        <span className="text-[13px] whitespace-nowrap text-mist sm:text-sm">
          <span className="hidden sm:inline">Boss time </span>
          <strong className="font-bold text-white">{clock(b.t)}</strong>
        </span>
      </div>
      {attack && (
        <p
          role="alert"
          // slides in as a warning, and flashes again when the attack begins
          key={`${attack.startM}-${b.inAttack}`}
          className={`slide-down flex items-center gap-2 ${b.inAttack ? "attack-flash" : ""} ${besideSwitch ? "self-start" : "self-center"} rounded-2xl px-4 py-2 text-sm font-bold sm:text-[15px] ${b.inAttack ? "bg-flame text-night" : "bg-warn-bg text-warn"}`}
        >
          <BoltIcon size={18} className={`shrink-0 ${b.inAttack ? "flicker" : ""}`} />
          {b.inAttack
            ? `Attack! ${Math.round(attack.grade)}% for ${shortDist(attack.endM - pos)} more. Hold on.`
            : `Attack in ${shortDist(attack.startM - pos)}: ${Math.round(attack.grade)}% for ${shortDist(attack.endM - attack.startM)}`}
        </p>
      )}
      {!attack && survived > 0 && (
        <p
          key={survived}
          role="status"
          className={`fade-away flex items-center gap-2 ${besideSwitch ? "self-start" : "self-center"} rounded-2xl bg-lime px-4 py-2 text-sm font-bold text-night sm:text-[15px]`}
        >
          <BoltIcon size={18} className="shrink-0" />
          Attack survived.
        </p>
      )}
    </section>
  );
}

/** Counts each time `n` goes down, so a flash can replay on every step lost. */
function useDrop(n: number) {
  const prev = useRef(n);
  const [drops, setDrops] = useState(0);
  useEffect(() => {
    if (n < prev.current) setDrops((d) => d + 1);
    prev.current = n;
  }, [n]);
  return drops;
}

/** Counts attacks that just ended, for a short "survived" note. */
function useSurvived(inAttack: boolean, startM: number | undefined) {
  const was = useRef<number | null>(null);
  const [count, setCount] = useState(0);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (inAttack) was.current = startM ?? null;
    else if (was.current !== null) {
      was.current = null;
      setCount((c) => c + 1);
      setShown(true);
    }
  }, [inAttack, startM]);
  useEffect(() => {
    if (!shown) return;
    const t = setTimeout(() => setShown(false), 2600);
    return () => clearTimeout(t);
  }, [shown, count]);
  return shown ? count : 0;
}

/** Gold ghost, Silver target and the next landmark, as small chips over the run map. */
export function BossChips({ s, compact = false }: { s: Snapshot; compact?: boolean }) {
  const b = bossLive(s);
  const { pos, nextMark, nextCp } = b;
  const chip = compact
    ? "rounded-xl bg-night/90 backdrop-blur-sm px-2.5 py-1.5 text-[13px] whitespace-nowrap text-mist"
    : "rounded-2xl bg-night/90 backdrop-blur-sm px-3.5 py-2 text-sm whitespace-nowrap text-mist";
  const pill = compact ? "mr-1.5 px-2 text-[11px]" : "mr-2";
  return (
    <>
      <span className={chip}>
        <RankPill rank="gold" className={pill} />
        {b.ghostBehindS > 0 ? (
          compact ? (
            <>
              Ghost <strong className="font-bold text-white">+{clock(b.ghostBehindS)}</strong>
            </>
          ) : (
            <>
              Ghost is <strong className="font-bold text-white">{clock(b.ghostBehindS)}</strong> ahead (
              {shortDist(b.ghostAheadM)})
            </>
          )
        ) : (
          <>
            {compact ? "Lead " : "You lead the ghost by "}
            <strong className="font-bold text-lime">{clock(-b.ghostBehindS)}</strong>
          </>
        )}
      </span>
      <span className={chip}>
        <RankPill rank="silver" className={pill} />
        {b.silverBehindS > 0 ? (
          <>
            <strong className="font-bold text-white">{clock(b.silverBehindS)}</strong> behind
            {!compact && " target"}
          </>
        ) : (
          <>
            <strong className="font-bold text-lime">{clock(-b.silverBehindS)}</strong> under
            {!compact && " target"}
          </>
        )}
      </span>
      {nextMark && (
        <span className={`${chip} ${compact ? "hidden sm:inline" : ""}`}>
          {nextMark.name} in <strong className="font-bold text-white">{shortDist(nextMark.d - pos)}</strong>
          {nextCp === nextMark && " (checkpoint)"}
        </span>
      )}
      {!compact && nextCp && nextCp !== nextMark && (
        <span className={chip}>
          Checkpoint {nextCp.name} in <strong className="font-bold text-white">{shortDist(nextCp.d - pos)}</strong>
        </span>
      )}
    </>
  );
}
