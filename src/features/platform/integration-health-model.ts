import { z } from "zod";

const counter = z.number().int().nonnegative();
const dateTime = z.iso.datetime({ offset: true });
export const integrationHealthSchema = z.object({
  as_of: dateTime,
  worker: z
    .object({
      last_finished_at: dateTime,
      last_success_at: dateTime.nullable(),
      outcome: z.enum(["succeeded", "degraded", "failed"]),
    })
    .nullable(),
  jobs: z.object({
    total: counter,
    queued: counter,
    due: counter,
    oldest_due: dateTime.nullable(),
    failed: counter,
    dead: counter,
    latest_success: dateTime.nullable(),
  }),
  webhooks: z.object({
    latest_received: dateTime.nullable(),
    recent: counter,
    failed: counter,
    rejected: counter,
  }),
});

export function integrationHealthState(data: unknown, failed: boolean) {
  const result = integrationHealthSchema.safeParse(data);
  if (failed || !result.success) return { state: "error" } as const;
  const snapshot = result.data;
  if (!snapshot.worker && !snapshot.jobs.total && !snapshot.webhooks.latest_received)
    return { state: "empty", snapshot } as const;
  return { state: "data", snapshot } as const;
}
