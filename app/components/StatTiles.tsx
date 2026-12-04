import type { TileData } from "~/lib/tiles";

// cycle of pastel backgrounds with a slight tilt, like stickers
const LOOKS = [
  "bg-butter -rotate-1",
  "bg-mint rotate-1",
  "bg-blush -rotate-[.5deg]",
  "bg-lilac rotate-1",
  "bg-pistachio -rotate-1",
  "bg-peach rotate-[.5deg]",
];

export function StatTiles({ tiles }: { tiles: TileData[] }) {
  return (
    <div className="mt-[18px] grid grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-3.5">
      {tiles.map((t, i) => (
        <div
          key={t.label}
          className={`rounded-[18px] border-3 border-ink px-3.5 py-2.5 shadow-pop-md ${
            t.hi ? "animate-wiggle bg-coral text-white text-shadow-[2px_2px_0_var(--color-ink)]" : LOOKS[i % LOOKS.length]
          }`}
        >
          <div className="text-[30px] leading-[1.1] font-bold">{t.value}</div>
          <div
            className={`text-[13px] font-semibold ${t.hi ? "text-shadow-[1px_1px_0_var(--color-ink)]" : "opacity-75"}`}
          >
            {t.label}
          </div>
        </div>
      ))}
    </div>
  );
}
