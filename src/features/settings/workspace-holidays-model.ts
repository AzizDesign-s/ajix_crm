import { z } from "zod";
const holidayDate = z.iso.date().refine((value) => value >= "1900-01-01" && value <= "2199-12-31");
const holidayName = z.string().trim().min(1).max(100);
export const holidayInput = z.discriminatedUnion("operation", [
  z.strictObject({ operation: z.literal("add"), date: holidayDate, name: holidayName }),
  z.strictObject({ operation: z.literal("remove"), id: z.uuid(), expected: z.iso.datetime({ offset: true }) }),
]);
export const holidayRows = z
  .array(
    z.object({
      id: z.uuid(),
      holiday_date: holidayDate,
      name: holidayName,
      updated_at: z.iso.datetime({ offset: true }),
    }),
  )
  .max(500);
export const holidayResult = z.object({
  status: z.enum(["saved", "invalid", "limit", "duplicate", "stale", "unavailable"]),
});
export type HolidayRow = z.infer<typeof holidayRows>[number];
