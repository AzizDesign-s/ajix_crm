import { getLocale, getTranslations } from "next-intl/server";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { auditCopy } from "@/features/platform/audit-view-copy";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils";
import type { WorkspaceContext } from "@/lib/permissions";
import {
  BRANCH_HISTORY_LIMIT,
  branchHistoryActions,
  branchHistoryOrganization,
  branchHistorySnapshot,
} from "./workspace-branch-history-model";

const actionLabels = {
  "workspace.branch_saved": "saved",
  "workspace.branch_archived": "archived",
  "workspace.branch_restored": "restored",
  "workspace.branch_hours_updated": "hours",
} as const;

export async function WorkspaceBranchHistory({
  ctx,
  branches,
}: {
  ctx: WorkspaceContext;
  branches: { id: string; name: string }[];
}) {
  const org = branchHistoryOrganization(ctx);
  if (!org) return null;
  const locale = await getLocale();
  const t = await getTranslations("workspaceBranchHistory");
  const copy = auditCopy(locale);
  const db = await createClient();
  const { data, error } = await db
    .from("audit_logs")
    .select("id,entity_id,action,actor_type,created_at")
    .eq("scope", "organization")
    .eq("organization_id", org)
    .eq("entity_type", "workspace_branches")
    .in("action", [...branchHistoryActions])
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(BRANCH_HISTORY_LIMIT + 1);
  const snapshot = error ? null : branchHistorySnapshot(data);
  const names = new Map(branches.map((branch) => [branch.id, branch.name]));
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
            {snapshot.limited && <p className="text-xs text-muted">{t("limited", { count: BRANCH_HISTORY_LIMIT })}</p>}
            <ul className="divide-y divide-border">
              {snapshot.rows.map((row) => (
                <li key={row.id} className="flex min-w-0 flex-wrap items-start justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{t(actionLabels[row.action])}</p>
                    <p className="text-sm break-words">{names.get(row.entity_id) ?? t("former")}</p>
                    <p className="text-xs text-muted">{copy[row.actor_type]}</p>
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
