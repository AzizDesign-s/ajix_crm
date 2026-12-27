import { z } from "zod";
import { quotaProgress } from "./platform-usage";
const count = z.int().nonnegative().max(Number.MAX_SAFE_INTEGER);
export const workspaceSeatSummary = z.object({
  active: count,
  reserved: count,
  limit: count.nullable(),
  available: count.nullable(),
  over_limit: count.nullable(),
  has_subscription: z.boolean(),
});
export function workspaceSeatWarning(raw: unknown) {
  const parsed = workspaceSeatSummary.safeParse(raw);
  if (!parsed.success) return null;
  const { active, reserved, limit, available, over_limit, has_subscription } = parsed.data;
  if (!has_subscription || limit === null || available === null || over_limit === null) return null;
  const used = active + reserved;
  if (
    !Number.isSafeInteger(used) ||
    available !== Math.max(0, limit - used) ||
    over_limit !== Math.max(0, used - limit)
  )
    return null;
  if (over_limit > 0) return { state: "over", over: over_limit } as const;
  if (available === 0) return { state: "full", over: 0 } as const;
  return quotaProgress(used, limit)?.state === "near" ? ({ state: "near", over: 0 } as const) : null;
}

// Current effective Full usage includes distinct reserved invitations; avoid fictitious percentages.
export function workspaceSeatProgress(raw: unknown) {
  const parsed = workspaceSeatSummary.safeParse(raw);
  if (!parsed.success) return null;
  const { active, reserved, limit, available, over_limit, has_subscription } = parsed.data;
  const used = active + reserved;
  if (
    !has_subscription ||
    limit === null ||
    limit <= 0 ||
    !Number.isSafeInteger(used) ||
    available !== Math.max(0, limit - used) ||
    over_limit !== Math.max(0, used - limit)
  )
    return null;
  const progress = quotaProgress(used, limit);
  return progress ? { ...progress, limit } : null;
}
