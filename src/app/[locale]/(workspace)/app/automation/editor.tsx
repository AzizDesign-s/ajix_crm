import type { ReactNode } from "react";
import { getLocale } from "next-intl/server";
import {
  getAllPipelines,
  getLeadSources,
  getLeadStatuses,
  getTags,
  localizedName,
  memberOptions,
} from "@/features/crm/lookups";
import { AutomationGate } from "@/features/automation/automation-gate";
import { AutomationBuilder, type AutomationValue } from "@/features/automation/builder";
import { requirePermission } from "@/lib/auth/workspace";
import { createClient } from "@/lib/supabase/server";

/** Server wrapper that loads option lists for the automation builder. */
export async function AutomationEditor({
  id,
  initial,
  companion,
}: {
  id?: string;
  initial?: AutomationValue;
  companion?: ReactNode;
}) {
  const ctx = await requirePermission("automation.manage");
  const orgId = ctx.organization.id;
  const supabase = await createClient();
  const locale = await getLocale();
  const gate = await AutomationGate({
    admin: ctx.role.is_superuser,
    next: id ? `/app/automation/${id}` : "/app/automation/new",
  });
  const [members, tags, sources, statuses, pipelines, { data: templates }] = await Promise.all([
    memberOptions(orgId),
    getTags(orgId),
    getLeadSources(orgId),
    getLeadStatuses(orgId),
    getAllPipelines(orgId),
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
      companion={companion}
      gate={gate}
      choices={{
        source_key: sources.map((row) => ({ value: row.key, label: localizedName(row, locale) })),
        status_key: statuses.map((row) => ({ value: row.key, label: localizedName(row, locale) })),
        pipeline_id: pipelines.map((row) => ({ value: row.id, label: row.name })),
        stage_id: pipelines.flatMap((pipeline) =>
          pipeline.stages.map((stage) => ({
            value: stage.id,
            label: pipeline.name + " · " + localizedName(stage, locale),
          })),
        ),
      }}
      members={members}
      tags={tags.map((t) => ({ value: t.id, label: t.name }))}
      templates={(templates ?? []).map((t) => ({ value: t.id, label: t.name }))}
    />
  );
}
