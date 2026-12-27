/**
 * Client/server-shared permission helpers. These mirror the database rules
 * for USABILITY (hiding buttons, navigation). Security is enforced by RLS and
 * SECURITY DEFINER workflow functions in PostgreSQL.
 */

export type RecordScope = "own" | "team" | "all";

export type FieldAccess = "hidden" | "read" | "edit";

export type WorkspaceContext = {
  accessLevel: "write" | "read" | "none";
  organization: {
    id: string;
    name: string;
    slug: string;
    status: string;
    timezone: string;
    currency: string;
    default_locale: string;
    branding: { logo_path?: string; primary_color?: string } | null;
    country: string;
    storage_used_bytes: number;
  };
  membership: { id: string; team_id: string | null; department_id: string | null; job_title: string | null };
  role: { id: string; key: string; name: string; is_superuser: boolean; rank: number };
  permissions: Record<string, RecordScope>;
  fieldPermissions: { entity: string; field: string; access: FieldAccess }[];
  modules: string[];
  settings: Record<string, unknown> & {
    tax_settings?: { vat_enabled?: boolean; default_rate?: number; tax_label?: string };
    quotation_settings?: {
      approval_required?: boolean;
      validity_days?: number;
      prefix?: string;
      default_terms?: string;
      design?: unknown;
    };
  };
  subscription: {
    status: string;
    package_name: string;
    trial_ends_at: string | null;
    current_period_end: string | null;
    grace_ends_at: string | null;
    user_limit: number | null;
    storage_limit_mb: number | null;
    seats_used: number;
    billing_cycle: string;
  } | null;
  userId: string;
};

const SCOPE_RANK: Record<RecordScope, number> = { own: 1, team: 2, all: 3 };

export function can(
  ctx: Pick<WorkspaceContext, "permissions" | "role" | "modules" | "accessLevel">,
  permission: string,
) {
  const moduleKey = moduleOfPermission(permission);
  if (ctx.accessLevel === "none") return false;
  if (moduleKey && !ctx.modules.includes(moduleKey) && !SYSTEM_MODULES.includes(moduleKey)) return false;
  if (ctx.role.is_superuser) return true;
  return permission in ctx.permissions;
}

export function canWrite(
  ctx: Pick<WorkspaceContext, "permissions" | "role" | "modules" | "accessLevel">,
  permission: string,
) {
  return ctx.accessLevel === "write" && can(ctx, permission);
}

export function scopeOf(ctx: Pick<WorkspaceContext, "permissions" | "role">, permission: string): RecordScope | null {
  if (ctx.role.is_superuser) return "all";
  return ctx.permissions[permission] ?? null;
}

export function scopeCovers(granted: RecordScope | null, requested: RecordScope) {
  return granted !== null && SCOPE_RANK[granted] >= SCOPE_RANK[requested];
}

/** Whether a user may act on a record owned by `ownerId`. Team membership is resolved by the caller. */
export function canActOnRecord(
  ctx: Pick<WorkspaceContext, "permissions" | "role" | "userId">,
  permission: string,
  ownerId: string | null,
  sameTeam = false,
) {
  const scope = scopeOf(ctx, permission);
  if (!scope) return false;
  if (scope === "all") return true;
  if (!ownerId) return false;
  if (ownerId === ctx.userId) return true;
  return scope === "team" && sameTeam;
}

export function fieldAccess(
  ctx: Pick<WorkspaceContext, "fieldPermissions" | "role">,
  entity: string,
  field: string,
): FieldAccess {
  if (ctx.role.is_superuser) return "edit";
  const canonical =
    entity === "contact" && ["emails", "extra_emails", "email_normalized"].includes(field)
      ? "email"
      : entity === "contact" && ["phones", "extra_phones", "phone_normalized"].includes(field)
        ? "phone"
        : field;
  return ctx.fieldPermissions.find((f) => f.entity === entity && f.field === canonical)?.access ?? "edit";
}

/** Removes hidden fields from a record before it is sent to the client. */
export function redactFields<T extends Record<string, unknown>>(
  ctx: Pick<WorkspaceContext, "fieldPermissions" | "role">,
  entity: string,
  record: T,
): T {
  if (ctx.role.is_superuser) return record;
  const copy: Record<string, unknown> = { ...record };
  const hidden = new Set(
    ctx.fieldPermissions.filter((rule) => rule.entity === entity && rule.access === "hidden").map((rule) => rule.field),
  );
  // Derived table cells must not reveal values removed from the original record.
  const addDerived = (inputs: string[], outputs: string[]) => {
    if (inputs.some((field) => hidden.has(field))) for (const field of outputs) hidden.add(field);
  };
  if (entity === "lead" || entity === "contact") {
    addDerived(["email", "phone"], ["contact"]);
    addDerived(["email"], ["emails", "extra_emails", "email_normalized"]);
    addDerived(["phone"], ["phones", "extra_phones", "phone_normalized"]);
    addDerived(["full_name", "first_name", "last_name"], ["full_name", "first_name", "last_name"]);
  }
  if (entity === "deal") addDerived(["value", "probability"], ["weighted", "weighted_value", "weighted_revenue"]);
  addDerived(["owner_id"], ["owner_name"]);
  for (const field of hidden) delete copy[field];
  return copy as T;
}

/** Drops fields the role may not edit from an update payload. */
export function stripReadOnlyFields<T extends Record<string, unknown>>(
  ctx: Pick<WorkspaceContext, "fieldPermissions" | "role">,
  entity: string,
  payload: T,
): Partial<T> {
  if (ctx.role.is_superuser) return payload;
  const copy: Record<string, unknown> = { ...payload };
  for (const rule of ctx.fieldPermissions) {
    if (rule.entity === entity && rule.access !== "edit") {
      delete copy[rule.field];
      if (entity === "contact") {
        if (rule.field === "email") {
          delete copy.emails;
          delete copy.extra_emails;
        }
        if (rule.field === "phone") {
          delete copy.phones;
          delete copy.extra_phones;
        }
      }
    }
  }
  return copy as Partial<T>;
}

export const SYSTEM_MODULES = ["dashboard", "team", "roles", "settings"];

export function moduleOfPermission(permission: string) {
  const prefix = permission.split(".")[0] ?? "";
  if (prefix === "integrations" || prefix === "audit") return "settings";
  return prefix;
}

export function hasModule(ctx: Pick<WorkspaceContext, "modules">, module: string) {
  return SYSTEM_MODULES.includes(module) || ctx.modules.includes(module);
}

export type PlatformAccess = {
  roleKey: string;
  roleName: string;
  permissions: string[];
  userId: string;
};

export function canPlatform(access: Pick<PlatformAccess, "permissions">, permission: string) {
  return access.permissions.includes("platform.all") || access.permissions.includes(permission);
}
