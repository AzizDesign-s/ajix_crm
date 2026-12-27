import { z } from "zod";
export const approvalTiming = z.object({
  remind_hours: z.number().int().min(1).max(720),
  deadline_hours: z.number().int().min(1).max(2160).nullable(),
});
export type ApprovalTiming = z.infer<typeof approvalTiming>;

/** When a waiting request passes the workspace's deadline, or null when none is set. */
export function approvalDue(requestedAt: string | null, hours: number | null | undefined, now: Date) {
  if (!requestedAt || !hours) return null;
  const due = new Date(new Date(requestedAt).getTime() + hours * 3_600_000);
  return Number.isNaN(due.getTime()) ? null : { at: due.toISOString(), late: due <= now };
}
