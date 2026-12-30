import "server-only";
import { parseDealAgeFilter } from "@/features/deals/deal-age-model";
import { hasCreatedDateRange, parseCreatedDateRange } from "@/lib/created-date-range";
import { getAllPipelines, getLeadStatuses } from "@/features/crm/lookups";
import {
  dealAdvancedExpression,
  emptyDealGroup,
  hasDealFilterGroup,
  parseDealFilterGroup,
} from "@/features/deals/advanced-deal-filter-model";
import { needsSafeDirectory } from "@/features/crm/workspace-safe-directory-model";
import {
  emptyLeadGroup,
  hasLeadAdvancedFilter,
  leadAdvancedExpression,
  parseLeadAdvancedFilter,
} from "@/features/leads/advanced-lead-filter-model";
import type { WorkspaceContext } from "@/lib/permissions";
import { readRecordRules } from "@/lib/record-rules-server";
import { createClient } from "@/lib/supabase/server";
import { workspaceExportSearch, type planWorkspaceExport } from "@/lib/workspace-export";

export type MatchTable = "leads" | "contacts" | "companies" | "deals" | "products";

/** One reading of the list filters, shared by exports and by "select all matching", so both cover the same rows. */
export async function workspaceMatchQuery({
  ctx,
  table,
  filterParams,
  plan,
  hidden,
  projection,
  ids,
}: {
  ctx: WorkspaceContext;
  table: MatchTable;
  filterParams: URLSearchParams;
  plan: Extract<ReturnType<typeof planWorkspaceExport>, { sort: string }>;
  hidden: Set<string>;
  projection: string;
  ids?: string[];
}) {
  const leadDates =
    table === "leads" && hasCreatedDateRange(filterParams)
      ? parseCreatedDateRange(
          filterParams,
          !hidden.has("created_at") && plan.view !== "archived" && !needsSafeDirectory(ctx),
          ctx.organization.timezone,
        )
      : null;
  if (leadDates && !leadDates.ok)
    return {
      ok: false as const,
      status: 400,
      code: "invalid_filters",
      message: "The created-date filter is invalid or unavailable.",
    };
  const boundedLeadDates = leadDates?.ok ? leadDates.range : null;
  let advanced = emptyLeadGroup;
  if (table === "leads" && hasLeadAdvancedFilter(filterParams)) {
    if (needsSafeDirectory(ctx) || plan.view === "archived")
      return {
        ok: false as const,
        status: 403,
        code: "forbidden",
        message: "Advanced filters are unavailable for this view.",
      };
    const statuses =
      filterParams.has("leadStatus") && !hidden.has("status_id") ? await getLeadStatuses(ctx.organization.id) : [];
    const group = parseLeadAdvancedFilter(filterParams, {
      status: statuses
        .filter((status) => status.category !== "converted" && status.is_active)
        .map((status) => status.id),
      priority: !hidden.has("priority"),
    });
    if (!group.ok)
      return {
        ok: false as const,
        status: 400,
        code: "invalid_filters",
        message: "The advanced export filters are invalid.",
      };
    advanced = group.group;
  }
  const dealAge =
    table === "deals"
      ? parseDealAgeFilter(
          filterParams,
          !needsSafeDirectory(ctx) && !hidden.has("status") && !hidden.has("created_at"),
          Date.now(),
        )
      : null;
  if (dealAge && !dealAge.ok)
    return {
      ok: false as const,
      status: 400,
      code: "invalid_filters",
      message: "The deal age filter is invalid or unavailable.",
    };
  const ageCutoff = dealAge?.ok ? dealAge.cutoff : null;
  let advancedDeal = emptyDealGroup;
  if (table === "deals" && hasDealFilterGroup(filterParams)) {
    if (needsSafeDirectory(ctx))
      return {
        ok: false as const,
        status: 403,
        code: "forbidden",
        message: "Advanced filters are unavailable for this view.",
      };
    const pipelines =
      filterParams.has("dealStage") && !hidden.has("stage_id") ? await getAllPipelines(ctx.organization.id) : [];
    const group = parseDealFilterGroup(filterParams, {
      status: !hidden.has("status"),
      stages: pipelines.flatMap((pipeline) => pipeline.stages.map((stage) => stage.id)),
      closeDate: !hidden.has("expected_close_date"),
    });
    if (!group.ok)
      return {
        ok: false as const,
        status: 400,
        code: "invalid_filters",
        message: "The advanced export filters are invalid.",
      };
    advancedDeal = group.group;
  }
  const rules = await readRecordRules(ctx, table, filterParams, hidden);
  if (!rules.ok || (plan.view === "archived" && filterParams.has("rules")))
    return {
      ok: false as const,
      status: 400,
      code: "invalid_filters",
      message: "Some list conditions are invalid or unavailable.",
    };
  const supabase = await createClient();
  const fetchPage = async (offset: number, size: number, count = false, head = false) => {
    let query = supabase
      .from(table)
      .select(projection, count ? { count: "exact", head } : undefined)
      .eq("organization_id", ctx.organization.id);
    if (ids) query = query.in("id", ids);
    // Match the live workspace lists; soft-deleted records are never part of a standard export.
    query = query.is("deleted_at", null);
    if (table === "contacts" || table === "companies") query = query.is("archived_at", null);
    if (plan.view === "active") query = query.is("archived_at", null).is("converted_at", null);
    else if (plan.view === "converted") query = query.not("converted_at", "is", null);
    else if (plan.view === "archived") query = query.not("archived_at", "is", null);
    if (boundedLeadDates)
      query = query.gte("created_at", boundedLeadDates.start).lt("created_at", boundedLeadDates.end);
    if (ageCutoff) query = query.eq("status", "open").lte("created_at", ageCutoff);
    for (const [param, column, value] of plan.filters) {
      if (table === "leads" && param === "owner" && value === "unassigned") query = query.is("owner_id", null);
      else query = query.eq(column, value);
    }
    const search = plan.q ? workspaceExportSearch(plan.q, plan.search) : null;
    const expression =
      table === "deals" ? dealAdvancedExpression(advancedDeal, search) : leadAdvancedExpression(advanced, search);
    if (plan.q && !search) query = query.is("id", null);
    else if (expression) query = query.or(expression);
    query = rules.narrow(query);
    query = query.order(plan.sort, {
      ascending: plan.direction === "asc",
      ...(table === "contacts" ? {} : { nullsFirst: false }),
    });
    if (plan.sort !== "id") query = query.order("id", { ascending: true });
    return query.range(offset, offset + size - 1);
  };
  return { ok: true as const, fetchPage, dealAge, advanced, advancedDeal };
}
