import { ErrorState } from "@/components/ui/feedback";
import { optimusCreateButtonClass } from "@/components/platform/optimus-create-form";
import {
  OptimusCommercialHeader as PageHeader,
  OptimusCommercialScreen,
} from "@/features/platform/optimus-commercial-ui";
import { KanbanSquare, Plus } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { EntityTable } from "@/components/data-table/entity-table";
import type { BulkAction, ColumnSpec } from "@/components/data-table/record-table";
import { buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getPipelines, localizedName, memberNameMap, memberOptions } from "@/features/crm/lookups";
import { Link } from "@/i18n/navigation";
import { requirePermission } from "@/lib/auth/workspace";
import { escapeSearch, parseListParams, type SearchParams } from "@/lib/list-params";
import { can, canWrite, redactFields } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata() {
  const t = await getTranslations("deals");
  return { title: t("title") };
}

export default async function DealsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { locale } = await params;
  const ctx = await requirePermission("deals.read");
  const t = await getTranslations("deals");
  const tc = await getTranslations("common");
  const list = parseListParams(await searchParams, {
    sortable: ["created_at", "name", "value", "expected_close_date", "probability"],
    defaultSort: "created_at",
    filters: ["status", "owner", "pipeline", "stage"],
  });
  const orgId = ctx.organization.id;
  const [pipelines, names, owners] = await Promise.all([
    getPipelines(orgId),
    memberNameMap(orgId),
    memberOptions(orgId),
  ]);
  const stageById = new Map(pipelines.flatMap((p) => p.stages.map((s) => [s.id, s])));
  const supabase = await createClient();
  let query = supabase
    .from("deals")
    .select(
      "id, name, status, value, currency, probability, expected_close_date, stage_id, pipeline_id, owner_id, created_at, contacts(full_name), companies(name)",
      { count: "exact" },
    )
    .eq("organization_id", orgId)
    .is("deleted_at", null);
  if (list.filters.status) query = query.eq("status", list.filters.status);
  if (list.filters.owner) query = query.eq("owner_id", list.filters.owner === "me" ? ctx.userId : list.filters.owner);
  if (list.filters.pipeline) query = query.eq("pipeline_id", list.filters.pipeline);
  if (list.filters.stage) query = query.eq("stage_id", list.filters.stage);
  if (list.q) query = query.ilike("name", `%${escapeSearch(list.q)}%`);
  const { data, count, error } = await query
    .order(list.sort, { ascending: list.direction === "asc", nullsFirst: false })
    .range(list.from, list.to);

  const rows = (data ?? []).map((d) => {
    const stage = stageById.get(d.stage_id);
    return redactFields(ctx, "deal", {
      ...d,
      stage_name: stage ? localizedName(stage, locale) : "—",
      stage_tone: stage?.kind === "won" ? "green" : stage?.kind === "lost" ? "red" : stage?.color,
      weighted: Math.round((Number(d.value) * (d.probability ?? stage?.probability ?? 0)) / 100),
      contact_name: (d.contacts as unknown as { full_name: string } | null)?.full_name ?? null,
      company_name: (d.companies as unknown as { name: string } | null)?.name ?? null,
      owner_name: d.owner_id ? names.get(d.owner_id) : null,
    });
  });
  const columns: ColumnSpec[] = [
    { key: "name", label: t("name"), type: "link", href: "/app/deals", subKey: "company_name", sortable: true },
    { key: "stage_name", label: t("stage"), type: "badge", toneKey: "stage_tone" },
    { key: "value", label: tc("value"), type: "currency", sortable: true, align: "end" },
    { key: "weighted", label: t("weighted"), type: "currency", align: "end", hideOnMobile: true },
    { key: "expected_close_date", label: t("expectedClose"), type: "date", sortable: true },
    { key: "contact_name", label: t("contact"), hideOnMobile: true },
    { key: "owner_name", label: tc("owner"), type: "user" },
  ];
  const bulk: BulkAction[] = [
    canWrite(ctx, "deals.update") && { key: "assign", label: tc("assignTo"), options: owners },
    canWrite(ctx, "deals.delete") && {
      key: "delete",
      label: tc("delete"),
      destructive: true,
      confirm: tc("cannotUndo"),
    },
  ].filter(Boolean) as BulkAction[];

  return (
    <OptimusCommercialScreen>
      <PageHeader
        area="analytics"
        list
        title={t("title")}
        actions={
          <>
            <Link href="/app/deals/board" className={buttonClass("outline")}>
              <KanbanSquare />
              {t("board")}
            </Link>
            {canWrite(ctx, "deals.create") ? (
              <Link href="/app/deals/new" className={optimusCreateButtonClass()}>
                <Plus />
                {t("new")}
              </Link>
            ) : null}
          </>
        }
      />
      {error ? (
        <ErrorState title={locale === "ar" ? "تعذر تحميل السجلات" : "Could not load records"} />
      ) : (
        <Card>
          <EntityTable
            entity="deals"
            rows={rows}
            columns={columns}
            total={count ?? 0}
            page={list.page}
            pageSize={list.pageSize}
            sort={list.sort}
            direction={list.direction}
            bulkActions={bulk}
            timezone={ctx.organization.timezone}
            exportHref={can(ctx, "deals.export") ? "/api/export/deals" : undefined}
            filters={[
              {
                key: "status",
                label: tc("status"),
                options: [
                  { value: "open", label: t("open") },
                  { value: "won", label: t("won") },
                  { value: "lost", label: t("lost") },
                ],
              },
              {
                key: "pipeline",
                label: t("pipeline"),
                options: pipelines.map((p) => ({ value: p.id, label: p.name })),
              },
              { key: "owner", label: tc("owner"), options: [{ value: "me", label: tc("you") }, ...owners] },
            ]}
            emptyTitle={t("emptyTitle")}
            emptyBody={t("emptyBody")}
          />
        </Card>
      )}
    </OptimusCommercialScreen>
  );
}
