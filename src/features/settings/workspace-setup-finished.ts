import "server-only";
import { can, type WorkspaceContext } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

/** Setup steps whose result is already in the workspace, so nobody has to tick them by hand. */
export async function finishedSetupSteps(ctx: WorkspaceContext): Promise<ReadonlySet<string>> {
  const db = await createClient();
  const org = ctx.organization.id;
  const any = (table: "leads" | "deals" | "invitations" | "web_forms" | "import_jobs") =>
    db.from(table).select("id", { count: "exact", head: true }).eq("organization_id", org).limit(1);
  const [profile, settings, members, invitations, leads, deals, imports, forms] = await Promise.all([
    db
      .from("organizations")
      .select("name,contact_email,contact_phone,address,city,timezone,currency,branding,created_at")
      .eq("id", org)
      .maybeSingle(),
    db.from("organization_settings").select("updated_at,updated_by").eq("organization_id", org).maybeSingle(),
    db
      .from("organization_memberships")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", org)
      .eq("status", "active"),
    can(ctx, "team.manage") ? any("invitations") : null,
    can(ctx, "leads.read") ? any("leads") : null,
    can(ctx, "deals.read") ? any("deals") : null,
    can(ctx, "leads.import") ? any("import_jobs") : null,
    can(ctx, "marketing.manage") ? any("web_forms") : null,
  ]);
  const some = (result: { count: number | null; error: unknown } | null) => !result?.error && (result?.count ?? 0) > 0;
  const company = profile.data;
  const done = new Set<string>();
  if (company?.name && company.contact_email && company.contact_phone && (company.address || company.city))
    done.add("profile");
  if ((company?.branding as { logo_path?: string } | null)?.logo_path) done.add("branding");
  // Someone saved the workspace settings; the values it starts with do not count.
  if (settings.data?.updated_by && company?.timezone && company.currency) done.add("business");
  if (some(deals)) done.add("sales");
  if ((!members.error && (members.count ?? 0) > 1) || some(invitations)) done.add("team");
  if (some(imports) || some(leads)) done.add("import");
  if (some(forms)) done.add("integrations");
  return done;
}
