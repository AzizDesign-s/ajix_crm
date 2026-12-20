import { z } from "zod";

const name = z.string().trim().min(1).max(80);
export const automationDraftInput = z.object({ name, days: z.enum(["7", "30"]) });
export const automationDraftRows = z.array(
  z.object({ id: z.string().uuid(), name, deadline_days: z.union([z.literal(7), z.literal(30)]) }),
);
