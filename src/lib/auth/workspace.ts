import "server-only";
import { cookies } from "next/headers";
import { cache } from "react";
import { ORG_COOKIE } from "@/config/site";
import { can, canWrite, hasModule, type WorkspaceContext } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { go } from "./redirect";
import { getAccessSummary } from "./session";

type RawContext = {
  access_level: "write" | "read" | "none";
  reason?: string;
  organization: WorkspaceContext["organization"];
  membership: WorkspaceContext["membership"];
  role: WorkspaceContext["role"];
  permissions: WorkspaceContext["permissions"];
  field_permissions: WorkspaceContext["fieldPermissions"];
  modules: string[];
  settings: WorkspaceContext["settings"];
  subscription: WorkspaceContext["subscription"];
};

type Resolution = { ok: true; ctx: WorkspaceContext } | { ok: false; redirect: string; status: 401 | 403 };

/**
 * Resolves the active organization for the signed-in user and loads the
 * authorization context (membership, role, permissions, modules,
 * subscription). Never redirects — usable from route handlers.
 */
export const resolveWorkspace = cache(async (): Promise<Resolution> => {
  const summary = await getAccessSummary();
  if (!summary) return { ok: false, redirect: "/login", status: 401 };

  const orgs = summary.organizations.filter((o) => o.membership_status === "active");
  if (orgs.length === 0) {
    if (summary.platform?.status === "active") return { ok: false, redirect: "/admin", status: 403 };
    return { ok: false, redirect: "/unauthorized?reason=no_workspace", status: 403 };
  }

  const cookieStore = await cookies();
  const preferred = cookieStore.get(ORG_COOKIE)?.value;
  const chosen =
    orgs.find((o) => o.id === preferred && o.access_level !== "none") ??
    orgs.find((o) => o.access_level !== "none") ??
    orgs[0]!;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_workspace_context", { p_org: chosen.id });
  const raw = data as RawContext | null;
  if (error || !raw) return { ok: false, redirect: "/unauthorized", status: 403 };
  if (raw.access_level === "none")
    return { ok: false, redirect: `/suspended?reason=${encodeURIComponent(raw.reason ?? "inactive")}`, status: 403 };

  return {
    ok: true,
    ctx: {
      accessLevel: raw.access_level,
      organization: raw.organization,
      membership: raw.membership,
      role: raw.role,
      permissions: raw.permissions ?? {},
      fieldPermissions: raw.field_permissions ?? [],
      modules: raw.modules ?? [],
      settings: raw.settings ?? {},
      subscription: raw.subscription,
      userId: summary.user_id,
    },
  };
});

/** Page/action variant: redirects when there is no usable workspace. */
export const getWorkspace = cache(async (): Promise<WorkspaceContext> => {
  const r = await resolveWorkspace();
  if (!r.ok) return go(r.redirect);
  return r.ctx;
});

export async function requireModule(module: string) {
  const ctx = await getWorkspace();
  if (!hasModule(ctx, module)) return go(`/app/unavailable?module=${module}`);
  return ctx;
}

export async function requirePermission(permission: string, options: { write?: boolean } = {}) {
  const ctx = await getWorkspace();
  const allowed = options.write ? canWrite(ctx, permission) : can(ctx, permission);
  if (!allowed) {
    const moduleKey = permission.split(".")[0] ?? "";
    if (!hasModule(ctx, moduleKey) && !["integrations", "audit"].includes(moduleKey))
      return go(`/app/unavailable?module=${moduleKey}`);
    return go("/unauthorized");
  }
  return ctx;
}
