import { z } from "zod";

export const goalMetrics = ["leads", "conversions", "deals_won", "revenue"] as const;
export const goalPeriods = ["month", "quarter", "year"] as const;
export const goalScopes = ["organization", "department", "team", "employee", "pipeline"] as const;
export type GoalMetric = (typeof goalMetrics)[number];
export type GoalPeriod = (typeof goalPeriods)[number];
export type GoalScope = (typeof goalScopes)[number];

const amount = z.string().regex(/^\d+(\.\d+)?$/);
const option = z.array(z.object({ id: z.uuid(), name: z.string() }));
export const goalList = z.object({
  can_set: z.boolean(),
  rows: z
    .array(
      z.object({
        id: z.uuid(),
        metric: z.enum(goalMetrics),
        period: z.enum(goalPeriods),
        scope: z.enum(goalScopes),
        name: z.string().nullable(),
        starts_on: z.iso.date(),
        ends_on: z.iso.date(),
        target: amount,
        currency: z.string().nullable(),
        achieved: amount.nullable(),
        percentage: amount.nullable(),
        mine: z.boolean(),
        state: z.enum(["upcoming", "current", "ended"]),
      }),
    )
    .max(200),
  options: z.object({ department: option, team: option, employee: option, pipeline: option }).optional(),
});
export type GoalList = z.infer<typeof goalList>;

/** Combinations this page owns. Other revenue targets already have their own panel. */
export function goalAllowed(metric: GoalMetric, period: GoalPeriod, scope: GoalScope) {
  if (metric === "revenue") return scope === "pipeline" || (scope !== "organization" && period !== "month");
  return scope !== "pipeline" || metric === "deals_won";
}

export const goalInput = z
  .strictObject({
    org: z.uuid(),
    metric: z.enum(goalMetrics),
    period: z.enum(goalPeriods),
    scope: z.enum(goalScopes),
    ref: z.uuid().nullable(),
    next: z.boolean(),
    target: z
      .string()
      .trim()
      .regex(/^\d{1,12}(\.\d{1,2})?$/),
  })
  .refine((goal) => goalAllowed(goal.metric, goal.period, goal.scope))
  .refine((goal) => (goal.scope === "organization") === (goal.ref === null))
  .refine((goal) => Number(goal.target) > 0 && (goal.metric === "revenue" || Number.isInteger(Number(goal.target))));

export const allocationModel = z.object({
  month: z.iso.date(),
  currency: z.string(),
  organization: amount.nullable(),
  departments: amount,
  teams: amount,
  employees: amount,
  rows: z.array(z.object({ id: z.uuid(), name: z.string(), target: amount.nullable(), employees: amount })),
});

/** What is left of a target after the level below it, in exact hundredths. Negative means over-allocated. */
export function unallocated(target: string | null, allocated: string) {
  if (target === null) return null;
  return (Math.round(Number(target) * 100) - Math.round(Number(allocated) * 100)) / 100;
}
