import { z } from "zod";
import type { RecordScope } from "@/lib/permissions";
const count = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).nullable();
export const employeeRecordSummary = z.strictObject({
  scope: z.enum(["own", "manager"]),
  assigned: z.strictObject({
    leads: count,
    contacts: count,
    companies: count,
    deals: count,
    quotations: count,
    activities: count,
  }),
  performance: z.strictObject({
    new_leads: count,
    won_deals: count,
    completed_tasks: count,
    completed_followups: count,
  }),
});
export type EmployeeRecordKind = keyof z.infer<typeof employeeRecordSummary>["assigned"];
export function employeeAssignedHref(
  kind: EmployeeRecordKind,
  viewerId: string,
  viewerTeamId: string | null,
  readScope: RecordScope | null,
  target: { user_id: string; team_id: string | null } | null,
) {
  if (!target || !readScope || !z.uuid().safeParse(target.user_id).success) return null;
  const own = target.user_id === viewerId;
  if (!own && readScope !== "all" && !(readScope === "team" && viewerTeamId && viewerTeamId === target.team_id))
    return null;
  if (kind === "activities")
    return (
      "/app/activities?who=" +
      (own ? "mine" : readScope === "team" ? "team" : "all") +
      (own ? "" : "&owner=" + encodeURIComponent(target.user_id))
    );
  return "/app/" + kind + "?owner=" + (own ? "me" : encodeURIComponent(target.user_id));
}
