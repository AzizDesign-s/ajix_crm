import { z } from "zod";
import { can, scopeOf, type WorkspaceContext } from "@/lib/permissions";
import { unitWorkloadAccess } from "./workspace-unit-workload-model";
export type UnitSelection = { kind: "team" | "department"; id: string };
export type UnitOption = UnitSelection & { name: string };
export function teamInsightsAccess(ctx: WorkspaceContext) {
  const team = scopeOf(ctx, "team.read"),
    reports = scopeOf(ctx, "reports.read"),
    deals = scopeOf(ctx, "deals.read");
  const directory = can(ctx, "team.read") && (team === "all" || (team === "team" && Boolean(ctx.membership.team_id)));
  return (
    directory &&
    (unitWorkloadAccess(ctx) ||
      (can(ctx, "reports.read") &&
        can(ctx, "deals.read") &&
        (reports === "all" || reports === "team") &&
        (deals === "all" || deals === "team")))
  );
}
export function permittedInsightUnits(ctx: WorkspaceContext, rows: UnitOption[]) {
  const team = scopeOf(ctx, "team.read");
  if (!teamInsightsAccess(ctx)) return [];
  const filtered = team === "all" ? rows : rows.filter((r) => r.kind === "team" && r.id === ctx.membership.team_id);
  return Array.from(new Map(filtered.map((r) => [r.kind + ":" + r.id, r])).values()).sort(
    (a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id),
  );
}
export function teamInsightSelection(value: string | string[] | undefined, options: UnitOption[]) {
  if (value === undefined || value === "") return { status: "all" } as const;
  if (typeof value !== "string") return { status: "invalid" } as const;
  const m = /^(team|department):(.+)$/.exec(value);
  if (!m || !z.uuid().safeParse(m[2]).success) return { status: "invalid" } as const;
  const found = options.find((o) => o.kind === m[1] && o.id === m[2]);
  return found ? ({ status: "selected", unit: found } as const) : ({ status: "invalid" } as const);
}
