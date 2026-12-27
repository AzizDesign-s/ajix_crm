import { z } from "zod";
const time = z.string().regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/);
const days = z
  .array(z.number().int().min(0).max(6))
  .min(1)
  .max(7)
  .refine((d) => new Set(d).size === d.length);
const fields = { days, start: time, end: time };
export const branchHours = z.strictObject(fields).refine((v) => v.end > v.start);
const revision = { id: z.uuid(), expected: z.iso.datetime({ offset: true }) };
export const branchHoursInput = z.discriminatedUnion("operation", [
  z.strictObject({ ...revision, operation: z.literal("inherit") }),
  z.strictObject({ ...revision, operation: z.literal("override"), ...fields }).refine((v) => v.end > v.start),
]);
export const branchHoursResult = z.object({ status: z.enum(["saved", "invalid", "stale", "unavailable"]) });
