import { z } from "zod";

const count = z.number().int().nonnegative();
/** Runs of the last 30 days by automation. An automation without runs is not listed. */
export const automationUsage = z.record(
  z.uuid(),
  z.object({ succeeded: count, failed: count, skipped: count, waiting: count }),
);
export type AutomationUsage = z.infer<typeof automationUsage>[string];
export const automationUsageParts = (usage: AutomationUsage) =>
  (["succeeded", "failed", "skipped", "waiting"] as const).filter((key) => usage[key] > 0);
