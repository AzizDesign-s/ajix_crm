import { z } from "zod";

export const bulkSelectionLimit = 500;
export const bulkCounts = z.object({
  requested: z.number().int().nonnegative(),
  updated: z.number().int().nonnegative(),
  unchanged: z.number().int().nonnegative().optional(),
});

/** Null when every requested record was handled, or when the action does not report counts. */
export function bulkShortfall(data: unknown) {
  const parsed = bulkCounts.safeParse(data);
  if (!parsed.success) return null;
  const { requested, updated, unchanged = 0 } = parsed.data;
  const skipped = requested - updated - unchanged;
  return skipped > 0 ? { requested, updated, skipped } : null;
}
