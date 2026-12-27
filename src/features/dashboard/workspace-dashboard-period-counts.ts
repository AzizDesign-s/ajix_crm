import { dashboardView } from "@/features/crm/workspace-dashboard-view";
import { fieldAccess, type WorkspaceContext } from "@/lib/permissions";

/** Counts are taken from the already authorized aggregate; absent and invalid values are never zeros. */
export function dashboardPeriodCounts(
  ctx: WorkspaceContext,
  data: { leads?: { converted_in_period?: unknown }; deals?: { won?: unknown; lost?: unknown } },
) {
  const view = dashboardView(ctx);
  const visible = (entity: string, ...fields: string[]) =>
    fields.every((field) => fieldAccess(ctx, entity, field) !== "hidden");
  const count = (value: unknown, allowed: boolean) =>
    allowed && typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
  return {
    converted: count(data.leads?.converted_in_period, view.leads && visible("lead", "id", "converted_at")),
    won: count(data.deals?.won, view.dealWon && visible("deal", "id")),
    lost: count(data.deals?.lost, view.dealLost && visible("deal", "id")),
  };
}
