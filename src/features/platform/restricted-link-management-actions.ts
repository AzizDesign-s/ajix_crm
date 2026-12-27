"use server";
import { z } from "zod";
import { getWorkspace } from "@/lib/auth/workspace";
import { canWrite, scopeOf } from "@/lib/permissions";
import type { RestrictedLinkAudience } from "./restricted-link-management-model";
import { createClient } from "@/lib/supabase/server";

const inputs = z.object({
  organization: z.uuid(),
  subscription: z.uuid(),
  version: z.uuid(),
  role: z.uuid(),
  license: z.enum(["lite", "billing"]),
  allowTasks: z.boolean(),
});
const failures = z.enum([
  "invalid",
  "unsupported_class",
  "launch_disabled",
  "not_approved",
  "unavailable",
  "conflict",
  "invalid_role",
  "missing_permission",
  "over_capacity",
  "existing_access_or_invite",
  "forbidden",
]);
const preview = z.object({
  status: z.union([z.literal("ready"), failures]),
  approval: z.iso.datetime({ offset: true }).optional(),
  capacity: z.number().nonnegative().optional(),
  active: z.number().nonnegative().optional(),
  reserved: z.number().nonnegative().optional(),
});
const issued = z.object({
  status: z.literal("issued"),
  token: z.string().regex(/^rl_[0-9a-f]{64}$/),
  expires_at: z.iso.datetime({ offset: true }),
});
const props = (p: z.infer<typeof inputs>) => ({
  p_org: p.organization,
  p_subscription: p.subscription,
  p_version: p.version,
  p_role: p.role,
  p_license: p.license,
  p_allow_status_update: p.allowTasks,
});
const fault = (error: { code: string }) =>
  error.code === "42501"
    ? ("forbidden" as const)
    : error.code === "40001" || error.code === "55P03"
      ? ("conflict" as const)
      : ("unavailable" as const);
async function audienceAllowed(audience: RestrictedLinkAudience, organization: string) {
  if (audience === "platform") return true;
  if (audience !== "workspace") return false;
  const ctx = await getWorkspace();
  return (
    ctx.organization.id === organization &&
    ctx.role.is_superuser &&
    canWrite(ctx, "team.manage") &&
    scopeOf(ctx, "team.manage") === "all"
  );
}
export async function checkRestrictedLinkIssue(raw: unknown, audience: RestrictedLinkAudience = "platform") {
  const p = inputs.safeParse(raw);
  if (!p.success) return { status: "invalid" } as const;
  if (!(await audienceAllowed(audience, p.data.organization))) return { status: "forbidden" } as const;
  const db = await createClient(),
    r = await db.rpc(
      audience === "workspace" ? "workspace_preview_restricted_link_issue" : "preview_restricted_link_issue",
      props(p.data),
    );
  if (r.error) return { status: fault(r.error) };
  return preview.safeParse(r.data).data ?? ({ status: "unavailable" } as const);
}
export async function issueRestrictedMemberLink(raw: unknown, audience: RestrictedLinkAudience = "platform") {
  const p = inputs
    .extend({ approval: z.iso.datetime({ offset: true }), email: z.email().max(254), confirmed: z.literal(true) })
    .safeParse(raw);
  if (!p.success) return { status: "invalid" } as const;
  if (!(await audienceAllowed(audience, p.data.organization))) return { status: "forbidden" } as const;
  const db = await createClient(),
    r = await db.rpc(
      audience === "workspace" ? "workspace_issue_restricted_license_link" : "issue_restricted_license_link",
      {
        ...props(p.data),
        p_approval: p.data.approval,
        p_email: p.data.email,
        p_confirm: p.data.confirmed,
      },
    );
  if (r.error) return { status: fault(r.error) };
  const value = issued.safeParse(r.data);
  return value.success ? value.data : { status: failures.safeParse(r.data?.status).data ?? "unavailable" };
}
export async function revokeRestrictedMemberLink(raw: unknown, audience: RestrictedLinkAudience = "platform") {
  const p = z.object({ organization: z.uuid(), id: z.uuid(), confirmed: z.literal(true) }).safeParse(raw);
  if (!p.success) return "invalid" as const;
  if (!(await audienceAllowed(audience, p.data.organization))) return "forbidden" as const;
  const db = await createClient(),
    r = await db.rpc(
      audience === "workspace" ? "workspace_revoke_restricted_license_link" : "revoke_restricted_license_link",
      { p_org: p.data.organization, p_invite: p.data.id },
    );
  if (r.error) return fault(r.error);
  return r.data === "revoked" ? "revoked" : r.data === "conflict" ? "conflict" : "unavailable";
}
