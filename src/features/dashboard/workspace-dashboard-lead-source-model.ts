import { z } from "zod";
const count = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const rows = z.array(
  z.object({ name: z.string().min(1), count, converted: count }).refine((row) => row.converted <= row.count),
);
export function dashboardLeadSourceRows(raw: unknown) {
  const result = rows.safeParse(raw);
  if (!result.success) return null;
  return result.data
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "en"))
    .map((row) => ({ ...row, rate: row.count ? Math.round((row.converted / row.count) * 100) : null }));
}
