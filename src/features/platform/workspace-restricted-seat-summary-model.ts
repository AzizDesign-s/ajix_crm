import { z } from "zod";
import { workspaceSeatWarning } from "./workspace-seat-summary-model";
const count = z.int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const pool = z.strictObject({
  license: z.enum(["lite", "billing"]),
  approved: count.nullable(),
  active: count,
  reserved: count.nullable(),
  available: count.nullable(),
  over_limit: count.nullable(),
  armed: z.boolean(),
});
const summary = z.strictObject({
  runtime_enabled: z.boolean(),
  eligible_subscription: z.boolean(),
  expiry: z.iso.datetime({ offset: true }).nullable(),
  pools: z.array(pool).length(2),
});
export function restrictedSeatSummary(raw: unknown) {
  const result = summary.safeParse(raw);
  if (!result.success) return null;
  const data = result.data;
  if (new Set(data.pools.map((p) => p.license)).size !== 2) return null;
  for (const p of data.pools) {
    if (p.approved === null) {
      if (p.reserved !== null || p.available !== null || p.over_limit !== null || p.armed) return null;
      continue;
    }
    if (
      !data.eligible_subscription ||
      p.reserved === null ||
      p.over_limit !== Math.max(0, p.active + p.reserved - p.approved)
    )
      return null;
    if (data.runtime_enabled && p.armed) {
      if (p.available !== Math.max(0, p.approved - p.active - p.reserved)) return null;
    } else if (p.available !== null) return null;
  }
  return data;
}
export function restrictedSeatWarning(p: z.infer<typeof pool>, runtime: boolean) {
  if (p.over_limit !== null && p.over_limit > 0) return { state: "over", over: p.over_limit } as const;
  if (!runtime || !p.armed || p.reserved === null) return null;
  return workspaceSeatWarning({
    active: p.active,
    reserved: p.reserved,
    limit: p.approved,
    available: p.available,
    over_limit: p.over_limit,
    has_subscription: true,
  });
}
