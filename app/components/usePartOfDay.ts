import { useEffect, useState } from "react";

export type PartOfDay = "night" | "morning" | "day";

const partOfDay = (h: number): PartOfDay => (h >= 18 || h < 4 ? "night" : h < 10 ? "morning" : "day");

/**
 * The local part of the day, for copy like "Tonight's stage". Starts as
 * "night" (the pre-rendered HTML can't know the time) and corrects itself
 * after hydration.
 */
export function usePartOfDay(): PartOfDay {
  const [p, setP] = useState<PartOfDay>("night");
  useEffect(() => setP(partOfDay(new Date().getHours())), []);
  return p;
}
