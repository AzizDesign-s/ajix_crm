import "server-only";
import { getTranslations } from "next-intl/server";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { Link } from "@/i18n/navigation";
import type { WorkspaceContext } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import {
  conversionLeadAccess,
  conversionLeadNamesVisible,
  conversionLeadProjection,
  type ConversionParent,
} from "./related-conversion-leads-model";

/** The caller must first verify the parent via workspace_related_records. Never use a service-role client. */
export async function RelatedConversionLeads({
  ctx,
  parent,
  id,
}: {
  ctx: WorkspaceContext;
  parent: ConversionParent;
  id: string;
}) {
  if (!conversionLeadAccess(ctx, parent)) return null;
  const [db, t, nav] = await Promise.all([
    createClient(),
    getTranslations("relatedWorkspaceRecords"),
    getTranslations("nav"),
  ]);
  const namesVisible = conversionLeadNamesVisible(ctx);
  // Exact historical conversion relationship only. Inner lead RLS and the explicit tenant/deletion predicates prevent orphan/foreign rows.
  const rows = await db
    .from("lead_conversions")
    .select(namesVisible ? "lead_id,leads!inner(id,full_name)" : "lead_id,leads!inner(id)")
    .eq("organization_id", ctx.organization.id)
    .eq(parent === "contacts" ? "contact_id" : "company_id", id)
    .eq("leads.organization_id", ctx.organization.id)
    .is("leads.deleted_at", null)
    .order("lead_id")
    .limit(6);
  const visible = rows.error ? null : conversionLeadProjection(rows.data, namesVisible);
  return (
    <Card>
      <CardHeader title={t("group", { records: nav("leads") })} />
      {visible === null ? (
        <ErrorState title={t("unavailable")} />
      ) : visible.length === 0 ? (
        <EmptyState title={t("empty")} />
      ) : (
        <>
          <ul className="divide-y divide-border">
            {visible.slice(0, 5).map((row) => (
              <li className="px-5 py-2.5" key={row.id}>
                <Link className="text-sm break-words hover:text-primary" href={`/app/leads/${row.id}`}>
                  <bdi>{row.name || t("view")}</bdi>
                </Link>
              </li>
            ))}
          </ul>
          {visible.length > 5 ? (
            <p className="border-t border-border px-5 py-3 text-xs text-muted">{t("limited")}</p>
          ) : null}
        </>
      )}
    </Card>
  );
}
