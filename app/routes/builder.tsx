import { BuilderView } from "~/components/BuilderView";
import type { Route } from "./+types/builder";

export function meta({}: Route.MetaArgs) {
  return [
    { title: "Build a route · Trailrunner" },
    { name: "description", content: "Pick a start point and a distance, and get a loop with elevation to run." },
    { name: "theme-color", content: "#0f1433" },
  ];
}

/** Route builder: a start point and a distance in, a loop with elevation out. */
export default function Builder() {
  return <BuilderView />;
}
