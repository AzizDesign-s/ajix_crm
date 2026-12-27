import { z } from "zod";
import { WORKSPACE_REPORT_RANGES, WORKSPACE_REPORTS } from "./workspace-saved-report-model";

export const reminderFrequencies = ["daily", "weekly", "monthly"] as const;
export const reminderLimit = 10;
const row = z.object({
  id: z.uuid(),
  report: z.string(),
  days: z.number().int(),
  frequency: z.enum(reminderFrequencies),
  next_on: z.iso.date(),
});
export type ReportReminder = z.infer<typeof row>;

export function readReportReminders(input: unknown): ReportReminder[] | null {
  const parsed = z.array(row).max(reminderLimit).safeParse(input);
  return parsed.success ? parsed.data : null;
}

export const reminderChange = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("add"),
    report: z.enum(WORKSPACE_REPORTS),
    days: z.number().refine((value) => WORKSPACE_REPORT_RANGES.some((range) => range === value)),
    frequency: z.enum(reminderFrequencies),
  }),
  z.strictObject({ action: z.literal("remove"), id: z.uuid() }),
]);
