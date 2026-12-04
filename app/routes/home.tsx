import { RunView } from "~/components/RunView";
import { SetupView } from "~/components/SetupView";
import { SummaryView } from "~/components/SummaryView";
import { useTrailRunner } from "~/hooks/useTrailRunner";
import type { Route } from "./+types/home";

export function meta({}: Route.MetaArgs) {
  return [
    { title: "Treadmillie" },
    { name: "description", content: "Run GPX routes on an FTMS treadmill: the incline follows the hills." },
    { name: "theme-color", content: "#0f1433" },
  ];
}

/** Three screens, picked by the run session: plan, run, and the recap after. */
export default function Home() {
  const { runner, snapshot: s } = useTrailRunner();
  const state = s.route ? s.session?.state : undefined;

  if (state === "running" || state === "paused") return <RunView s={s} runner={runner} />;
  if (state === "finished" || state === "stopped") return <SummaryView s={s} runner={runner} />;
  return <SetupView s={s} runner={runner} />;
}
