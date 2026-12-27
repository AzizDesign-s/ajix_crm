import { z } from "zod";

export const taskReminder = z.object({
  at: z.iso.datetime({ offset: true }).nullable(),
  sent: z.boolean(),
  open: z.boolean(),
});
export type TaskReminder = z.infer<typeof taskReminder>;
export const YEAR_MS = 365 * 86_400_000;

export function reminderTimeAllowed(at: string | null, now = Date.now()) {
  const time = at ? Date.parse(at) : NaN;
  return time > now && time <= now + YEAR_MS;
}
