import { z } from "zod";
const uuid = z.uuid(),
  instant = z.iso.datetime({ offset: true });
export const discovery = z
  .array(
    z.object({
      organization_id: uuid,
      name: z.string(),
      license_key: z.enum(["billing", "lite"]),
      subscription_id: uuid,
      can_update_tasks: z.boolean(),
    }),
  )
  .max(30);
export type RestrictedWorkspace = z.infer<typeof discovery>[number];
export function selectRestrictedWorkspace(list: RestrictedWorkspace[], requested: unknown) {
  if (requested === undefined) return list.length === 1 ? list[0] : undefined;
  const id = uuid.safeParse(requested);
  return id.success ? list.find((row) => row.organization_id === id.data) : undefined;
}
export const assignedTasks = z
  .array(
    z.object({
      id: uuid,
      status: z.enum(["open", "in_progress", "completed"]),
      priority: z.enum(["low", "medium", "high", "urgent"]),
      due_at: instant.nullable(),
      completed_at: instant.nullable(),
    }),
  )
  .max(30);
export const billingSummary = z.object({
  subscription_id: uuid,
  status: z.enum(["active", "trialing", "grace", "suspended"]),
  billing_cycle: z.enum(["monthly", "annual", "custom"]),
  currency: z.string(),
  plan_name: z.string().nullable(),
  plan_version: z.int().nullable(),
  current_period_end: instant.nullable(),
  trial_ends_at: instant.nullable().optional(),
  grace_ends_at: instant.nullable().optional(),
  storage_used_bytes: z.int().nonnegative().max(Number.MAX_SAFE_INTEGER).optional(),
  storage_limit_mb: z.int().positive().nullable().optional(),
  active_full_seats: z.int().nonnegative(),
  effective_full_seat_limit: z.int().nonnegative().nullable(),
  invoices: z
    .array(
      z.object({
        invoice_number: z.string(),
        status: z.enum(["issued", "partially_paid", "paid", "overdue", "void"]),
        due_date: z.iso.date(),
        issued_at: instant,
        currency: z.string(),
        total: z.number().finite(),
        balance_due: z.number().finite(),
      }),
    )
    .max(25),
});
