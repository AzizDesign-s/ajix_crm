import { getTags, memberOptions } from "@/features/crm/lookups";
import { AutomationBuilder, type AutomationValue } from "@/features/automation/builder";
import { requirePermission } from "@/lib/auth/workspace";
import { createClient } from "@/lib/supabase/server";

/** Server wrapper that loads option lists for the automation builder. */
export async function AutomationEditor({ id, initial }: { id?: string; initial?: AutomationValue }) {
  const ctx = await requirePermission("automation.manage");
  const orgId = ctx.organization.id;
  const supabase = await createClient();
  const [members, tags, { data: templates }] = await Promise.all([
    memberOptions(orgId),
    getTags(orgId),
    supabase
      .from("email_templates")
      .select("id, name")
      .eq("organization_id", orgId)
      .eq("is_active", true)
      .order("name"),
  ]);
  return (
    <AutomationBuilder
      id={id}
      initial={initial}
      members={members}
      tags={tags.map((t) => ({ value: t.id, label: t.name }))}
      templates={(templates ?? []).map((t) => ({ value: t.id, label: t.name }))}
    />
  );
}
