import { z } from "zod";
export const usageWorkspaceId = z.uuid();
export const workspaceUsageHistory = z.object({
  workspace: z.string(),
  rows: z
    .array(
      z.object({
        day_utc: z.iso.date(),
        active_seats: z.number().int().nonnegative(),
        storage_bytes: z.number().int().nonnegative(),
      }),
    )
    .max(30),
});
