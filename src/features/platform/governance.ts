import { z } from "zod";
import { first, type SearchParams } from "@/lib/list-params";

export const retentionFilters = ["all", "due", "soon", "scheduled", "missing"] as const;
export type RetentionState = Exclude<(typeof retentionFilters)[number], "all">;

export function governanceFilter(value: SearchParams[string]) {
  const candidate = first(value);
  return retentionFilters.find((item) => item === candidate) ?? "all";
}

export function governanceToday(now: Date, daysAhead = 0) {
  const day = new Date(now);
  day.setUTCDate(day.getUTCDate() + daysAhead);
  return day.toISOString().slice(0, 10);
}

const date = z.iso.date();
export function retentionState(deadline: unknown, today: string, soonThrough?: string): RetentionState {
  if (typeof deadline !== "string" || !date.safeParse(deadline).success) return "missing";
  if (deadline <= today) return "due";
  return soonThrough && deadline <= soonThrough ? "soon" : "scheduled";
}
