import { z } from "zod";
export const workspaceActivityDetail = z.strictObject({
  record: z.object({
    subject: z.string().optional(),
    type: z.enum(["task", "call", "meeting", "follow_up", "reminder", "email", "whatsapp"]).optional(),
    status: z.enum(["open", "in_progress", "completed", "cancelled"]).optional(),
    priority: z.enum(["low", "medium", "high", "urgent"]).optional(),
    description: z.string().nullable().optional(),
    due_at: z.string().nullable().optional(),
    start_at: z.string().nullable().optional(),
    end_at: z.string().nullable().optional(),
    completed_at: z.string().nullable().optional(),
    location: z.string().nullable().optional(),
    outcome: z.string().nullable().optional(),
    owner_id: z.uuid().nullable().optional(),
    updated_at: z.string().optional(),
  }),
  related: z
    .array(
      z.strictObject({
        kind: z.enum(["lead", "contact", "company", "deal", "quotation"]),
        id: z.uuid(),
        label: z.string(),
      }),
    )
    .max(5),
});
export const activityRelatedPath = {
  lead: "leads",
  contact: "contacts",
  company: "companies",
  deal: "deals",
  quotation: "quotations",
} as const;
