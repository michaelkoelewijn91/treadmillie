import { RunView } from "~/components/RunView";
import { SetupView } from "~/components/SetupView";
import { SummaryView } from "~/components/SummaryView";
import { useInclinist } from "~/hooks/useInclinist";
import type { Route } from "./+types/home";

export function meta({}: Route.MetaArgs) {
  return [
    { title: "Inclinist" },
    { name: "description", content: "Run GPX routes on an FTMS treadmill: the incline follows the hills." },
    { name: "application-name", content: "Inclinist" },
    { name: "apple-mobile-web-app-title", content: "Inclinist" },
    { property: "og:site_name", content: "Inclinist" },
    { property: "og:title", content: "Inclinist" },
    { property: "og:description", content: "Run GPX routes on an FTMS treadmill: the incline follows the hills." },
    { property: "og:url", content: "https://inclinist.com/" },
    { name: "theme-color", content: "#0f1433" },
  ];
}

/** Three screens, picked by the run session: plan, run, and the recap after. */
export default function Home() {
  const { runner, snapshot: s } = useInclinist();
  const state = s.route ? s.session?.state : undefined;

  if (state === "running" || state === "paused") return <RunView s={s} runner={runner} />;
  if (state === "finished" || state === "stopped") return <SummaryView s={s} runner={runner} />;
  return <SetupView s={s} runner={runner} />;
}
