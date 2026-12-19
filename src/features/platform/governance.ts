import { z } from "zod";
import { first, type SearchParams } from "@/lib/list-params";

export const retentionFilters = ["all", "due", "scheduled", "missing"] as const;
export type RetentionState = Exclude<(typeof retentionFilters)[number], "all">;

export function governanceFilter(value: SearchParams[string]) {
  const candidate = first(value);
  return retentionFilters.find((item) => item === candidate) ?? "all";
}

export function governanceToday(now: Date) {
  return now.toISOString().slice(0, 10);
}

const date = z.iso.date();
export function retentionState(deadline: unknown, today: string): RetentionState {
  if (typeof deadline !== "string" || !date.safeParse(deadline).success) return "missing";
  return deadline <= today ? "due" : "scheduled";
}
