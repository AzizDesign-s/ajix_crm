import { optimusCreateButtonClass } from "@/components/platform/optimus-create-form";
import {
  OptimusCommercialHeader as PageHeader,
  OptimusCommercialScreen,
} from "@/features/platform/optimus-commercial-ui";
import { List, Plus } from "lucide-react";
import { getTranslations } from "next-intl/server";
import type { KanbanColumn } from "@/components/kanban/kanban-board";
import { buttonClass } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/feedback";
import { WorkspaceBoardFallback } from "@/features/crm/workspace-board-fallback";
import { needsSafeDirectory } from "@/features/crm/workspace-safe-directory-model";
import type { SearchParams } from "@/lib/list-params";
import { getLeadStatuses, localizedName, memberNameMap } from "@/features/crm/lookups";
import { LeadBoard } from "@/features/leads/board";
import { Link } from "@/i18n/navigation";
import { requirePermission } from "@/lib/auth/workspace";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

const PER_COLUMN = 50;

export default async function LeadBoardPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { locale } = await params;
  const ctx = await requirePermission("leads.read");
  if (needsSafeDirectory(ctx))
    return <WorkspaceBoardFallback ctx={ctx} entity="leads" page={(await searchParams).projectionPage} />;
  const t = await getTranslations("leads");
  const board = await getTranslations("workspaceKanban");
  const tp = await getTranslations("priority");
  const orgId = ctx.organization.id;
  const [statuses, names] = await Promise.all([getLeadStatuses(orgId), memberNameMap(orgId)]);
  const supabase = await createClient();
  const active = statuses.filter((s) => s.is_active && s.category !== "converted");

  const results = await Promise.all(
    active.map((s) =>
      supabase
        .from("leads")
        .select("id, full_name, company_name, owner_id, estimated_value, currency, priority, next_follow_up_at", {
          count: "exact",
        })
        .eq("organization_id", orgId)
        .eq("status_id", s.id)
        .is("deleted_at", null)
        .is("archived_at", null)
        .is("converted_at", null)
        .order("created_at", { ascending: false })
        .limit(PER_COLUMN),
    ),
  );

  if (results.some((result) => result.error)) return <ErrorState title={board("unavailable")} body={board("retry")} />;
  if (!active.length) return <ErrorState title={board("noColumns")} body={board("configuration")} />;
  const columns: KanbanColumn[] = active.map((s, i) => ({
    id: s.id,
    title: localizedName(s, locale),
    tone: s.color,
    currency: ctx.organization.currency,

    items: (results[i]?.data ?? []).map((l) => ({
      id: l.id,
      title: l.full_name,
      subtitle: l.company_name,
      href: `/app/leads/${l.id}`,
      owner: l.owner_id ? names.get(l.owner_id) : null,
      value: l.estimated_value == null ? null : Number(l.estimated_value),
      currency: l.currency,
      badge:
        l.priority === "high" || l.priority === "urgent"
          ? { label: tp(l.priority), tone: l.priority === "urgent" ? "red" : "amber" }
          : null,
    })),
  }));

  return (
    <OptimusCommercialScreen>
      <PageHeader
        area="organizations"
        title={`${t("title")} · ${t("board")}`}
        description={t("kanbanHint")}
        actions={
          <>
            <Link href="/app/leads" className={buttonClass("outline")}>
              <List />
              {t("list")}
            </Link>
            {canWrite(ctx, "leads.create") ? (
              <Link href="/app/leads/new" className={optimusCreateButtonClass()}>
                <Plus />
                {t("new")}
              </Link>
            ) : null}
          </>
        }
      />
      <LeadBoard columns={columns} readOnly={!canWrite(ctx, "leads.update")} />
    </OptimusCommercialScreen>
  );
}
