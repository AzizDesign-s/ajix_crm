import { z } from "zod";
const count = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
export const employeeWorkload = z.strictObject({
  scope: z.enum(["own", "manager"]),
  pending: count,
  overdue: count.nullable(),
  completed: count.nullable(),
});
export type EmployeeWorkload = z.infer<typeof employeeWorkload>;

export function employeePendingTasksHref(input: {
  workload: unknown;
  viewerId: string;
  viewerTeamId: string | null;
  readScope: string | null;
  employee: { user_id: string; team_id: string | null } | null;
}) {
  if (!employeeWorkload.safeParse(input.workload).success || !input.employee) return null;
  const target = z.uuid().safeParse(input.employee.user_id);
  if (!target.success || !input.readScope) return null;
  const base = "/app/activities?view=tasks&due=pending";
  if (target.data === input.viewerId) return base + "&who=mine";
  if (input.readScope === "all") return base + "&who=all&owner=" + encodeURIComponent(target.data);
  if (input.readScope === "team" && input.viewerTeamId && input.viewerTeamId === input.employee.team_id)
    return base + "&who=team&owner=" + encodeURIComponent(target.data);
  return null;
}
