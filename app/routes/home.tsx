import { Bubble } from "~/components/Bubble";
import { ElevationProfile } from "~/components/ElevationProfile";
import { Header } from "~/components/Header";
import { LogPanel } from "~/components/LogPanel";
import { SettingsPanel } from "~/components/SettingsPanel";
import { StatTiles } from "~/components/StatTiles";
import { Toolbar } from "~/components/Toolbar";
import { useTrailRunner } from "~/hooks/useTrailRunner";
import { buildTiles } from "~/lib/tiles";
import type { Route } from "./+types/home";

export function meta({}: Route.MetaArgs) {
  return [
    { title: "Treadmill GPX runner" },
    { name: "description", content: "Run GPX routes on an FTMS treadmill: the incline follows the hills." },
  ];
}

export default function Home() {
  const { runner, snapshot: s } = useTrailRunner();

  return (
    <main className="mx-auto max-w-[900px] p-4.5">
      <Header />
      <Toolbar
        treadmillConnected={s.treadmillConnected}
        watchConnected={s.watchConnected}
        canFollow={!!s.route && (s.treadmillCanControl || s.watchConnected)}
        following={s.following}
        hasCsv={s.hasCsv}
        onConnect={runner.connectTreadmill}
        onDisconnect={runner.disconnectTreadmill}
        onToggleWatch={runner.toggleWatch}
        onGpx={runner.loadGpx}
        onToggleRoute={runner.toggleRoute}
        onCsv={runner.downloadCsv}
      />
      <Bubble>{s.status}</Bubble>
      <Bubble className="bg-ice">{s.routeInfo}</Bubble>
      <SettingsPanel settings={s.settings} onChange={runner.updateSettings} />
      <ElevationProfile
        route={s.route}
        routeDist={s.routeDist}
        following={s.following}
        speedKmh={s.treadmill.speedKmh ?? 0}
      />
      <StatTiles tiles={buildTiles(s)} />
      <LogPanel text={s.log} />
    </main>
  );
}
