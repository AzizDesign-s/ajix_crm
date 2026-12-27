import { z } from "zod";
import { can, fieldAccess, type WorkspaceContext } from "@/lib/permissions";

export const taskHistoryLimit = 50;
export const taskHistoryFields = [
  "subject",
  "description",
  "status",
  "priority",
  "owner_id",
  "due_at",
  "start_at",
  "end_at",
  "completed_at",
  "outcome",
  "location",
] as const;
const status = z.enum(["open", "in_progress", "completed", "cancelled"]);
const event = z
  .strictObject({
    id: z.uuid(),
    at: z.iso.datetime({ offset: true }),
    fields: z.array(z.enum(taskHistoryFields)).min(1).max(taskHistoryFields.length),
    from_status: status.nullable(),
    to_status: status.nullable(),
  })
  .refine((v) =>
    v.fields.includes("status")
      ? Boolean(v.from_status && v.to_status && v.from_status !== v.to_status)
      : v.from_status === null && v.to_status === null,
  );

export function canShowTaskHistory(ctx: WorkspaceContext) {
  return (
    can(ctx, "activities.read") &&
    ["id", "type", "updated_at"].every((field) => fieldAccess(ctx, "activity", field) !== "hidden")
  );
}
export function taskHistorySnapshot(raw: unknown) {
  const parsed = z
    .strictObject({
      created_at: z.iso.datetime({ offset: true }).nullable(),
      events: z.array(event).max(taskHistoryLimit + 1),
    })
    .safeParse(raw);
  if (!parsed.success) return null;
  return {
    createdAt: parsed.data.created_at,
    events: parsed.data.events.slice(0, taskHistoryLimit),
    limited: parsed.data.events.length > taskHistoryLimit,
  };
}
