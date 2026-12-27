import { getTranslations } from "next-intl/server";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { auditCopy } from "@/features/platform/audit-view-copy";
import { memberNameMap } from "@/features/crm/lookups";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils";
import type { WorkspaceContext } from "@/lib/permissions";
import { accessFieldName, permissionName } from "./access-names";
import {
  ROLE_HISTORY_LIMIT,
  roleGrantDelta,
  roleFieldDelta,
  roleHistoryScope,
  roleHistorySnapshot,
} from "./workspace-role-history-model";

export async function WorkspaceRoleHistory({
  ctx,
  roleId,
  locale,
}: {
  ctx: WorkspaceContext;
  roleId: string;
  locale: string;
}) {
  // The caller has already loaded this exact role in the current organization.
  const target = roleHistoryScope(ctx, roleId);
  if (!target) return null;
  const t = await getTranslations("workspaceRoleHistory");
  const access = await getTranslations("accessNames");
  const c = auditCopy(locale);
  const db = await createClient();
  // Directly linked role events only, under the existing authenticated audit RLS.
  // Do not fetch payloads or infer unlinked historical permission changes.
  const { data, error } = await db
    .from("audit_logs")
    .select("id, action, actor_id, actor_type, created_at")
    .eq("scope", "organization")
    .eq("organization_id", target.organizationId)
    .eq("entity_type", "organization_roles")
    .eq("entity_id", target.roleId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(ROLE_HISTORY_LIMIT + 1);
  const snapshot = error ? null : roleHistorySnapshot(data);
  const names = snapshot?.rows.length ? await memberNameMap(target.organizationId) : new Map<string, string>();
  const grantIds =
    snapshot?.rows.filter((event) => event.action === "role.permissions_changed").map((event) => event.id) ?? [];
  // Fetch only the typed scope delta of newly recorded grant events, never other
  // audit payloads. Every filter repeats the current authenticated role scope.
  const grantResult = grantIds.length
    ? await db
        .from("audit_logs")
        .select("id, changes")
        .eq("scope", "organization")
        .eq("organization_id", target.organizationId)
        .eq("entity_type", "organization_roles")
        .eq("entity_id", target.roleId)
        .eq("action", "role.permissions_changed")
        .in("id", grantIds)
    : null;
  const deltas = new Map(
    (grantResult?.error ? [] : (grantResult?.data ?? [])).map((row) => [row.id, roleGrantDelta(row.changes)]),
  );
  const fieldIds =
    snapshot?.rows.filter((event) => event.action === "role.field_access_changed").map((event) => event.id) ?? [];
  const fieldResult = fieldIds.length
    ? await db
        .from("audit_logs")
        .select("id, changes")
        .eq("scope", "organization")
        .eq("organization_id", target.organizationId)
        .eq("entity_type", "organization_roles")
        .eq("entity_id", target.roleId)
        .eq("action", "role.field_access_changed")
        .in("id", fieldIds)
    : null;
  const fieldDeltas = new Map(
    (fieldResult?.error ? [] : (fieldResult?.data ?? [])).map((row) => [row.id, roleFieldDelta(row.changes)]),
  );
  const scopeLabel = (value: "own" | "team" | "all" | null) => t(value ?? "notGranted");

  return (
    <Card className="mb-5 min-w-0">
      <CardHeader title={t("title")} description={t("description")} />
      <CardBody className="space-y-3">
        {!snapshot ? (
          <ErrorState title={t("unavailable")} />
        ) : !snapshot.rows.length ? (
          <EmptyState title={t("empty")} />
        ) : (
          <>
            {snapshot.limited && <p className="text-xs text-muted">{t("limited", { count: ROLE_HISTORY_LIMIT })}</p>}
            <ul className="divide-y divide-border">
              {snapshot.rows.map((event) => (
                <li key={event.id} className="flex min-w-0 flex-wrap items-start justify-between gap-x-4 gap-y-1 py-3">
                  <div className="min-w-0">
                    <p className="font-mono text-xs break-all">{event.action}</p>
                    <p className="text-xs text-muted">
                      {event.actor_id ? (names.get(event.actor_id) ?? c[event.actor_type]) : c[event.actor_type]}
                    </p>
                    {event.action === "role.field_access_changed" && (
                      <details className="mt-2 min-w-0 text-xs">
                        <summary className="cursor-pointer text-primary">{t("fieldChanges")}</summary>
                        {fieldDeltas.get(event.id) ? (
                          <ul className="mt-2 space-y-2">
                            {fieldDeltas.get(event.id)?.map(([field, change]) => (
                              <li key={field} className="min-w-0">
                                <p className="break-words">{accessFieldName(access, field)}</p>
                                <p className="text-muted">
                                  {t("previous")}: {t("access." + change.from)} · {t("current")}:{" "}
                                  {t("access." + change.to)}
                                </p>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p role="status" className="mt-2 text-muted">
                            {t("changesUnavailable")}
                          </p>
                        )}
                      </details>
                    )}
                    {event.action === "role.permissions_changed" && (
                      <details className="mt-2 min-w-0 text-xs">
                        <summary className="cursor-pointer text-primary">{t("changes")}</summary>
                        {deltas.get(event.id) ? (
                          <ul className="mt-2 space-y-2">
                            {deltas.get(event.id)?.map(([permission, change]) => (
                              <li key={permission} className="min-w-0">
                                <p className="break-words">{permissionName(access, permission)}</p>
                                <p className="text-muted">
                                  {t("previous")}: {scopeLabel(change.from)} · {t("current")}: {scopeLabel(change.to)}
                                </p>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p role="status" className="mt-2 text-muted">
                            {t("changesUnavailable")}
                          </p>
                        )}
                      </details>
                    )}
                  </div>
                  <time dateTime={event.created_at} className="text-xs text-muted">
                    {formatDateTime(event.created_at, locale, ctx.organization.timezone)}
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
