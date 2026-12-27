import { z } from "zod";
import { can, type WorkspaceContext } from "@/lib/permissions";
import { auditActorTypes } from "@/features/platform/audit-view-model";

export const PROFILE_HISTORY_LIMIT = 20;
export const profileActivityEntities = ["workspace_organization_profile", "workspace_business_profile"] as const;
const profileFields = [
  "name",
  "industry",
  "contact_name",
  "contact_email",
  "contact_phone",
  "website",
  "city",
  "address",
  "tax_registration_number",
  "timezone",
  "currency",
  "default_locale",
  "branding",
  "legal_name",
  "business_type",
  "company_size",
  "trade_license_number",
  "trade_license_authority",
  "trade_license_expiry",
  "billing_address",
  "country",
  "emirate_region",
] as const;
const entry = z
  .object({
    id: z.uuid(),
    action: z.enum(["workspace.organization_profile.updated", "workspace.business_profile.updated"]),
    entity_type: z.enum(profileActivityEntities),
    actor_id: z.uuid().nullable(),
    actor_type: z.enum(auditActorTypes),
    created_at: z.iso.datetime({ offset: true }),
    changes: z.object({ fields: z.array(z.enum(profileFields)).min(1).max(profileFields.length) }).nullable(),
  })
  .refine((row) =>
    row.action === "workspace.organization_profile.updated"
      ? row.entity_type === "workspace_organization_profile"
      : row.entity_type === "workspace_business_profile",
  );
export function profileHistoryOrganization(ctx: WorkspaceContext) {
  if (!can(ctx, "settings.manage") || !can(ctx, "audit.read")) return null;
  const org = z.uuid().safeParse(ctx.organization.id);
  return org.success ? org.data : null;
}
export function profileActivitySnapshot(raw: unknown) {
  const parsed = z
    .array(entry)
    .max(PROFILE_HISTORY_LIMIT + 1)
    .safeParse(raw);
  if (!parsed.success) return null;
  return { rows: parsed.data.slice(0, PROFILE_HISTORY_LIMIT), limited: parsed.data.length > PROFILE_HISTORY_LIMIT };
}
