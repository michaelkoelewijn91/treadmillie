import { useEffect, useState, useSyncExternalStore } from "react";
import { TrailRunner } from "~/lib/trail-runner";

/**
 * One TrailRunner per mounted page. Safe during pre-rendering: the store's
 * constructor touches no browser APIs and the incline loop starts in an effect.
 */
export function useTrailRunner() {
  const [runner] = useState(() => new TrailRunner());
  const snapshot = useSyncExternalStore(runner.subscribe, runner.getSnapshot, runner.getSnapshot);

  useEffect(() => {
    runner.start();
    return () => runner.stop();
  }, [runner]);

  return { runner, snapshot };
}
