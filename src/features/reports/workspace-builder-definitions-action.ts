"use server";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/workspace";
import { createClient } from "@/lib/supabase/server";
import { builderDatasets, customReportDefinition } from "./workspace-custom-report-builder-model";
const name = z.string().trim().min(1).max(50);
const schema = z.discriminatedUnion("intent", [
  z.strictObject({
    intent: z.literal("save"),
    name,
    dataset: builderDatasets,
    metrics: z.array(z.string()).min(1).max(3),
    start: z.iso.date(),
    end: z.iso.date(),
  }),
  z.strictObject({ intent: z.literal("rename"), id: z.uuid(), name }),
  z.strictObject({ intent: z.literal("delete"), id: z.uuid() }),
]);
export async function changeBuilderDefinition(input: unknown) {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return "failed" as const;
  const ctx = await requirePermission("reports.read");
  const db = await createClient();
  const d = parsed.data;
  if (
    d.intent === "save" &&
    !customReportDefinition({ dataset: d.dataset, metric: d.metrics, from: d.start, to: d.end }).run
  )
    return "failed" as const;
  const r = await db.rpc("change_workspace_builder_definition", {
    p_org: ctx.organization.id,
    p_intent: d.intent,
    ...(d.intent === "delete"
      ? { p_id: d.id }
      : d.intent === "rename"
        ? { p_id: d.id, p_name: d.name }
        : { p_name: d.name, p_dataset: d.dataset, p_metrics: d.metrics, p_start: d.start, p_end: d.end }),
  });
  if (r.error) return "failed" as const;
  return z.enum(["saved", "renamed", "deleted", "limit"]).safeParse(r.data).data ?? ("failed" as const);
}
