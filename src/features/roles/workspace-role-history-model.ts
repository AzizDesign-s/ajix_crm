import { z } from "zod";
import { auditActorTypes } from "@/features/platform/audit-view-model";
import { can, type WorkspaceContext } from "@/lib/permissions";

export const ROLE_HISTORY_LIMIT = 20;

export function roleHistoryScope(ctx: WorkspaceContext, roleId: string) {
  if (!can(ctx, "roles.read") || !can(ctx, "audit.read")) return null;
  const target = z.object({ organizationId: z.uuid(), roleId: z.uuid() }).safeParse({
    organizationId: ctx.organization.id,
    roleId,
  });
  return target.success ? target.data : null;
}

const events = z
  .array(
    z.object({
      id: z.uuid(),
      action: z.string().min(1),
      actor_id: z.uuid().nullable(),
      actor_type: z.enum(auditActorTypes),
      created_at: z.iso.datetime({ offset: true }),
    }),
  )
  .max(ROLE_HISTORY_LIMIT + 1);

export function roleHistorySnapshot(raw: unknown) {
  const parsed = events.safeParse(raw);
  if (!parsed.success) return null;
  return { rows: parsed.data.slice(0, ROLE_HISTORY_LIMIT), limited: parsed.data.length > ROLE_HISTORY_LIMIT };
}

const permissionScope = z.enum(["own", "team", "all"]).nullable();
const grantChange = z.object({ from: permissionScope, to: permissionScope }).refine(({ from, to }) => from !== to);
const grantDelta = z.object({
  permission_scopes: z.record(z.string().regex(/^[a-z_]+\.[a-z_]+$/), grantChange),
});

export function roleGrantDelta(raw: unknown) {
  const result = grantDelta.safeParse(raw);
  if (!result.success) return null;
  const entries = Object.entries(result.data.permission_scopes);
  if (!entries.length || entries.length > 400) return null;
  return entries.sort(([a], [b]) => a.localeCompare(b));
}

const fieldAccessValue = z.enum(["edit", "read", "hidden"]);
const fieldChange = z
  .strictObject({ from: fieldAccessValue, to: fieldAccessValue })
  .refine(({ from, to }) => from !== to);
const fieldDelta = z.strictObject({ field_access: z.record(z.string().regex(/^[a-z_]+\.[a-z_0-9]+$/), fieldChange) });
export function roleFieldDelta(raw: unknown) {
  const result = fieldDelta.safeParse(raw);
  if (!result.success) return null;
  const entries = Object.entries(result.data.field_access);
  return entries.length && entries.length <= 400 ? entries.sort(([a], [b]) => a.localeCompare(b)) : null;
}
