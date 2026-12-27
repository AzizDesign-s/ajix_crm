import { z } from "zod";
export const intakeStatuses = ["received", "processed", "failed", "ignored", "duplicate", "rejected"] as const;
export const intakeStatus = z.enum(intakeStatuses);
export type IntakeStatus = z.infer<typeof intakeStatus>;
export function recentIntakeFilter<T extends { status: IntakeStatus }>(rows: T[], selected: unknown) {
  const choice = intakeStatus.safeParse(selected);
  return choice.success ? rows.filter((row) => row.status === choice.data) : rows;
}
