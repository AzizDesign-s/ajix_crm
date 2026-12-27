import type { workspaceReportRange } from "./workspace-report-range-model";
import type { ReportRow } from "./workspace-report-comparison-model";

type Named = { id: string; name: string };
export type DrilldownContext = {
  report: string;
  period: NonNullable<ReturnType<typeof workspaceReportRange>>;
  filters: { owner_id?: string; pipeline_id?: string; source_id?: string };
  /** Directories this person can open. */
  lists: { leads: boolean; deals: boolean; quotations: boolean; activities: boolean };
  leadDates: boolean;
  statuses: Named[];
  sources: Named[];
  owners: Named[];
  pipeline?: { id: string; stages: Named[] };
};

/** An ambiguous name gets no link: opening the wrong records is worse than none. */
function only(rows: Named[], name: unknown) {
  const found = rows.filter((row) => row.name === name);
  return found.length === 1 ? found[0]!.id : null;
}

/** The record list behind one report row, or null when no existing list filter can represent it. */
export function reportRowHref(row: ReportRow, ctx: DrilldownContext): string | null {
  const { report, filters, lists, period } = ctx;
  const open = (path: string, params: Record<string, string | null | undefined>) =>
    `${path}?${new URLSearchParams(Object.entries(params).flatMap(([k, v]) => (v ? [[k, v]] : [])))}`;
  const dates = ctx.leadDates ? { createdFrom: period.from.slice(0, 10), createdThrough: period.to.slice(0, 10) } : {};
  const leadBase = { view: "all", owner: filters.owner_id, ...dates };
  if (report === "leads_by_status" && lists.leads) {
    const status = only(ctx.statuses, row.label);
    return status && open("/app/leads", { ...leadBase, status, source: filters.source_id });
  }
  if (report === "lead_sources" && lists.leads) {
    const source = only(ctx.sources, row.label);
    return source && open("/app/leads", { ...leadBase, source });
  }
  if (report === "conversion" && lists.leads && ctx.leadDates && /^\d{4}-(0[1-9]|1[0-2])$/.test(String(row.label))) {
    const [year, month] = String(row.label).split("-").map(Number) as [number, number];
    const first = `${row.label}-01`;
    const last = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
    return open("/app/leads", {
      view: "all",
      owner: filters.owner_id,
      source: filters.source_id,
      createdFrom: first > dates.createdFrom! ? first : dates.createdFrom,
      createdThrough: last < dates.createdThrough! ? last : dates.createdThrough,
    });
  }
  if (report === "pipeline" && lists.deals && ctx.pipeline) {
    const stage = only(ctx.pipeline.stages, row.label);
    return stage && open("/app/deals", { status: "open", pipeline: ctx.pipeline.id, stage, owner: filters.owner_id });
  }
  if (report === "won_lost" && lists.deals && (row.outcome === "won" || row.outcome === "lost"))
    return open("/app/deals", { status: row.outcome, pipeline: filters.pipeline_id, owner: filters.owner_id });
  if ((report === "sales_performance" || report === "team_performance") && lists.deals) {
    const owner = only(ctx.owners, row.label);
    return owner && open("/app/deals", { status: "won", owner, pipeline: filters.pipeline_id });
  }
  if (report === "quotations" && lists.quotations)
    return open("/app/quotations", {
      internal: String(row.internal_status ?? ""),
      customer: String(row.customer_status ?? ""),
      owner: filters.owner_id,
    });
  if (report === "activities" && lists.activities)
    return open("/app/activities", { type: String(row.label ?? ""), owner: filters.owner_id });
  return null;
}
