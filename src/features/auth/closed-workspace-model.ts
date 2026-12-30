import { z } from "zod";

export const closedWorkspacesSchema = z.array(
  z.object({
    id: z.uuid(),
    name: z.string(),
    support_email: z.string().nullable(),
    state: z.enum(["suspended", "archived", "cancelled", "none"]),
    ended_at: z.string().nullable(),
    invoices: z
      .array(
        z.object({ number: z.string(), balance: z.number(), currency: z.string(), due_date: z.string().nullable() }),
      )
      .nullable(),
    ticket: z
      .object({
        number: z.string(),
        status: z.string(),
        messages: z.array(z.object({ body: z.string(), at: z.string(), mine: z.boolean() })).nullable(),
      })
      .nullable(),
  }),
);
export type ClosedWorkspace = z.infer<typeof closedWorkspacesSchema>[number];
