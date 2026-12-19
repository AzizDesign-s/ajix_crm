import { z } from "zod";
import { parseListParams, type SearchParams } from "@/lib/list-params";

export const usageStates = ["within", "near", "full", "inactive", "unknown", "unlimited"] as const;
export type UsageState = (typeof usageStates)[number];

const count = z.number().int().nonnegative();
const limit = z.number().int().positive().nullable();
export const usageReport = z.object({
  total: count,
  measured_at: z.iso.datetime({ offset: true }),
  rows: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      slug: z.string(),
      workspace_status: z.enum(["active", "suspended", "archived", "offboarding"]),
      subscription_status: z.enum(["trialing", "active", "grace", "suspended"]).nullable(),
      active_seats: count,
      seat_limit: limit,
      storage_used_bytes: count,
      storage_limit_bytes: limit,
      usage_status: z.enum(usageStates),
    }),
  ),
});

export const usageHistory = z
  .array(
    z.object({
      day_utc: z.iso.date(),
      workspaces: count,
      active_seats: count,
      storage_bytes: count,
    }),
  )
  .max(30);

export function usageListParams(params: SearchParams) {
  const list = parseListParams(params, { sortable: [], defaultSort: "priority", filters: ["status"] });
  return { ...list, status: usageStates.find((state) => state === list.filters.status) };
}

export function quotaProgress(used: number, max: number | null) {
  if (max === null || max <= 0) return null;
  const ratio = used / max;
  const state = ratio >= 1 ? "full" : ratio >= 0.8 ? "near" : "within";
  return { ratio, state, meterValue: Math.max(0, Math.min(used, max)) } as const;
}
