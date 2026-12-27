import { z } from "zod";
import { canWrite, type WorkspaceContext } from "@/lib/permissions";
export const roleArchiveInput = z.strictObject({
  id: z.uuid(),
  operation: z.enum(["archive", "restore"]),
  expected: z.iso.datetime({ offset: true }),
});
export const roleArchiveResult = z.object({ status: z.enum(["saved", "invalid", "stale", "in_use", "unavailable"]) });
export function mayArchiveRole(
  ctx: WorkspaceContext,
  role: { id: string; rank: number; is_system: boolean; is_superuser: boolean },
  aal: string | null | undefined,
) {
  return (
    aal === "aal2" &&
    canWrite(ctx, "roles.manage") &&
    !role.is_system &&
    !role.is_superuser &&
    role.id !== ctx.role.id &&
    (ctx.role.is_superuser || role.rank < ctx.role.rank)
  );
}
