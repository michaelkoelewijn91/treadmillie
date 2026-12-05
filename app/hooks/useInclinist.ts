import { useEffect, useState, useSyncExternalStore } from "react";
import { Inclinist } from "~/lib/inclinist";

/**
 * One Inclinist per mounted page. Safe during pre-rendering: the store's
 * constructor touches no browser APIs and the incline loop starts in an effect.
 */
export function useInclinist() {
  const [runner] = useState(() => new Inclinist());
  const snapshot = useSyncExternalStore(runner.subscribe, runner.getSnapshot, runner.getSnapshot);

  useEffect(() => {
    runner.start();
    return () => runner.stop();
  }, [runner]);

  return { runner, snapshot };
}
