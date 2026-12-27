import { z } from "zod";
const name = z.string().trim().min(1).max(80),
  description = z.string().trim().max(300);
const revision = z.iso.datetime({ offset: true });
export const teamLifecycleInput = z.discriminatedUnion("operation", [
  z.strictObject({ operation: z.literal("create"), name, description }),
  z.strictObject({ operation: z.literal("edit"), id: z.uuid(), expected: revision, name, description }),
  z.strictObject({ operation: z.enum(["archive", "restore"]), id: z.uuid(), expected: revision }),
]);
export const teamLifecycleResult = z.object({
  status: z.enum(["saved", "invalid", "stale", "duplicate", "in_use", "target_in_use", "unavailable"]),
});
