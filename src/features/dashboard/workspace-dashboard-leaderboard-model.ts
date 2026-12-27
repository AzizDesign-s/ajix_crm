import { z } from "zod";

const row = z.object({
  owner_id: z.uuid(),
  name: z.string(),
  won_count: z.number().int().positive(),
  won_value: z.string().regex(/^\d+(\.\d{1,2})?$/),
  rank: z.number().int().positive().max(10),
});
const model = z.object({
  leaderboard_available: z.literal(true),
  leaderboard_scope: z.enum(["team", "all"]),
  leaderboard: z.array(row).max(10),
});
/** Old or incomplete API responses must never be displayed as a ranked cohort. */
export function workspaceDashboardLeaderboard(data: unknown) {
  const parsed = model.safeParse(data);
  if (!parsed.success) return null;
  const rows = parsed.data.leaderboard;
  const cents = (value: string) => {
    const [whole, fraction = ""] = value.split(".");
    return BigInt(whole!) * 100n + BigInt(fraction.padEnd(2, "0"));
  };
  if (new Set(rows.map((r) => r.owner_id)).size !== rows.length) return null;
  for (let i = 0; i < rows.length; i++) {
    const current = rows[i]!,
      previous = rows[i - 1];
    if (!previous) {
      if (current.rank !== 1) return null;
      continue;
    }
    const value = cents(current.won_value),
      prior = cents(previous.won_value);
    if (value > prior || current.rank !== (value === prior ? previous.rank : previous.rank + 1)) return null;
  }
  return { scope: parsed.data.leaderboard_scope, rows };
}
