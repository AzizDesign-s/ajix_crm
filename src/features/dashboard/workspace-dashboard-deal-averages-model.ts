import { z } from "zod";
const count = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const amount = z
  .string()
  .regex(/^\d+(?:\.\d{1,20})?$/)
  .nullable();
const days = z
  .string()
  .regex(/^\d+(?:\.\d)?$/)
  .nullable();
const schema = z.object({
  average_size: z.object({ count, value: amount }).nullable(),
  average_cycle: z.object({ count, days }).nullable(),
});
export function dashboardDealAverages(raw: unknown) {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) return { size: null, cycle: null };
  const { average_size: size, average_cycle: cycle } = parsed.data;
  return {
    size: size && (size.count === 0) === (size.value === null) ? size : null,
    cycle: cycle && (cycle.count === 0) === (cycle.days === null) ? cycle : null,
  };
}
