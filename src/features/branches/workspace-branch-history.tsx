import { getLocale, getTranslations } from "next-intl/server";
import { Archive, ArchiveRestore, Clock, Pencil } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Disclosure } from "@/components/ui/disclosure";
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

const actionIcons = { saved: Pencil, archived: Archive, restored: ArchiveRestore, hours: Clock } as const;
/** How many changes show before the rest are folded away. */
const LATEST = 5;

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
  type Row = NonNullable<typeof snapshot>["rows"][number];
  const list = (rows: Row[]) => (
    <ol className="space-y-1">
      {rows.map((row) => {
        const Icon = actionIcons[actionLabels[row.action]];
        return (
          <li key={row.id} className="flex min-w-0 items-start gap-3 rounded-lg py-2">
            <span
              aria-hidden
              className="grid size-8 shrink-0 place-items-center rounded-full bg-surface-muted text-muted [&_svg]:size-4"
            >
              <Icon />
            </span>
            <div className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
              <p className="min-w-0 text-sm break-words">
                <span className="font-medium">{t(actionLabels[row.action])}</span>
                {" · "}
                <bdi>{names.get(row.entity_id) ?? t("former")}</bdi>
              </p>
              <p className="text-xs text-muted">
                {copy[row.actor_type]}
                {" · "}
                <time dateTime={row.created_at}>
                  {formatDateTime(row.created_at, locale, ctx.organization.timezone)}
                </time>
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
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
            {list(snapshot.rows.slice(0, LATEST))}
            {snapshot.rows.length > LATEST ? (
              <Disclosure label={t("earlier", { count: snapshot.rows.length - LATEST })}>
                {list(snapshot.rows.slice(LATEST))}
                {snapshot.limited && (
                  <p className="text-xs text-muted">{t("limited", { count: BRANCH_HISTORY_LIMIT })}</p>
                )}
              </Disclosure>
            ) : null}
          </>
        )}
      </CardBody>
    </Card>
  );
}
