import { getTranslations } from "next-intl/server";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { auditCopy } from "@/features/platform/audit-view-copy";
import { memberNameMap } from "@/features/crm/lookups";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils";
import type { WorkspaceContext } from "@/lib/permissions";
import {
  PROFILE_HISTORY_LIMIT,
  profileActivityEntities,
  profileActivitySnapshot,
  profileHistoryOrganization,
} from "./workspace-profile-history-model";

export async function WorkspaceProfileHistory({ ctx, locale }: { ctx: WorkspaceContext; locale: string }) {
  const org = profileHistoryOrganization(ctx);
  if (!org) return null;
  const t = await getTranslations("workspaceProfileHistory");
  const c = auditCopy(locale);
  const db = await createClient();
  // Only explicitly customer-visible profile audit events; no platform records and no values.
  const { data, error } = await db
    .from("audit_logs")
    .select("id,action,entity_type,actor_id,actor_type,created_at,changes")
    .eq("scope", "organization")
    .eq("organization_id", org)
    .eq("entity_id", org)
    .in("entity_type", [...profileActivityEntities])
    .in("action", ["workspace.organization_profile.updated", "workspace.business_profile.updated"])
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(PROFILE_HISTORY_LIMIT + 1);
  const snapshot = error ? null : profileActivitySnapshot(data);
  const names = snapshot?.rows.length ? await memberNameMap(org) : new Map<string, string>();
  return (
    <Card className="min-w-0">
      <CardHeader title={t("title")} description={t("description")} />
      <CardBody className="space-y-3">
        {!snapshot ? (
          <ErrorState title={t("unavailable")} />
        ) : !snapshot.rows.length ? (
          <EmptyState title={t("empty")} />
        ) : (
          <>
            {snapshot.limited && <p className="text-xs text-muted">{t("limited", { count: PROFILE_HISTORY_LIMIT })}</p>}
            <ul className="divide-y divide-border">
              {snapshot.rows.map((row) => (
                <li key={row.id} className="flex min-w-0 flex-wrap items-start justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium">
                      {t(row.entity_type === "workspace_organization_profile" ? "general" : "business")}
                    </p>
                    <p className="text-xs text-muted">
                      {row.actor_id ? (names.get(row.actor_id) ?? c[row.actor_type]) : c[row.actor_type]}
                    </p>
                    {row.changes?.fields.length ? (
                      <p className="mt-1 text-xs [overflow-wrap:anywhere] text-muted">
                        {t("changed", {
                          fields: row.changes.fields
                            .map((field) => t("fields." + field))
                            .join(locale === "ar" ? "، " : ", "),
                        })}
                      </p>
                    ) : null}
                  </div>
                  <time dateTime={row.created_at} className="text-xs text-muted">
                    {formatDateTime(row.created_at, locale, ctx.organization.timezone)}
                  </time>
                </li>
              ))}
            </ul>
          </>
        )}
      </CardBody>
    </Card>
  );
}
