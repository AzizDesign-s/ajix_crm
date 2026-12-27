import { setLeadAdvancedFilter } from "./advanced-lead-filter-model";

export const sharedLeadPresets = ["high", "urgent"] as const;
export type SharedLeadPreset = (typeof sharedLeadPresets)[number];

export function sharedLeadPreset(value: unknown): SharedLeadPreset | null {
  return value === "high" || value === "urgent" ? value : null;
}

export function sharedLeadViewHref(value: unknown): string | null {
  const preset = sharedLeadPreset(value);
  if (!preset) return null;
  return (
    "/app/leads?" +
    setLeadAdvancedFilter("view=active&sort=created_at&dir=desc", {
      mode: "all",
      status: "",
      priority: preset,
    })
  );
}
