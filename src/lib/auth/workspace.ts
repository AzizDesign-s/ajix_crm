import "server-only";
import { noWorkspacePath } from "@/features/auth/access-routing";
import { cookies } from "next/headers";
import { cache } from "react";
import { ORG_COOKIE } from "@/config/site";
import { loadRequestFormats } from "@/lib/format-request";
import { can, canWrite, hasModule, type WorkspaceContext } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { go } from "./redirect";
import { getAccessSummary } from "./session";
import { readWorkspaceSelectorPreference } from "./workspace-selector-preference";
import { chooseWorkspace, selectorPreference, emptySelectorPreference } from "./workspace-selector-preference-model";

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

export function hasWorkspaceAccess(level: unknown) {
  return level === "read" || level === "write";
}

export async function loadWorkspaceContext(id: string): Promise<RawContext | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_workspace_context", { p_org: id });
  if (error || !data) return null;
  const raw = data as RawContext;
  if (raw.access_level === "none") return raw;
  return hasWorkspaceAccess(raw.access_level) && raw.organization?.id === id ? raw : null;
}

/** Workspaces whose security policy needs a verified second step in this session. */
export async function readTwoFactorBlocks(): Promise<string[]> {
  const { data, error } = await (await createClient()).rpc("my_two_factor_blocks");
  return error || !Array.isArray(data) ? [] : data.filter((id): id is string => typeof id === "string");
}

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
    return { ok: false, redirect: noWorkspacePath(summary.organizations), status: 403 };
  }

  const cookieStore = await cookies();
  const preferred = cookieStore.get(ORG_COOKIE)?.value;
  const cookieValid = orgs.some((o) => o.id === preferred && hasWorkspaceAccess(o.access_level));
  const preferences = cookieValid
    ? emptySelectorPreference
    : selectorPreference(
        await readWorkspaceSelectorPreference(),
        orgs.filter((o) => hasWorkspaceAccess(o.access_level)),
      );
  const chosen = chooseWorkspace(orgs, preferred, preferences)!;
  // Ask for the second step for the workspace the person had open, rather than quietly opening another one.
  const wanted = orgs.find((o) => o.id === preferred) ?? chosen;
  if (!hasWorkspaceAccess(wanted.access_level) && (await readTwoFactorBlocks()).includes(wanted.id))
    return { ok: false, redirect: "/mfa?next=%2Fapp", status: 403 };

  const raw = await loadWorkspaceContext(chosen.id);
  if (!raw) return { ok: false, redirect: "/unauthorized", status: 403 };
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
  // Every workspace page awaits this first, so its dates and numbers use the reader's own style.
  const r = await resolveWorkspace();
  if (!r.ok) return go(r.redirect);
  await loadRequestFormats(r.ctx.settings);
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
    if (options.write && ctx.accessLevel === "read" && can(ctx, permission))
      return go("/unauthorized?reason=read_only");
    return go("/unauthorized");
  }
  return ctx;
}
