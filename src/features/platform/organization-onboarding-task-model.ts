import { z } from "zod";

export const onboardingTaskInput = z.object({
  label: z.string().trim().min(1).max(120),
  assignee: z.uuid(),
  status: z.enum(["open", "done"]),
});
export const onboardingTaskList = z.object({
  signoffs: z
    .array(z.object({ id: z.uuid(), name: z.string().nullable(), at: z.iso.datetime({ offset: true }) }))
    .optional(),
  presetsAvailable: z.boolean().optional(),
  staff: z.array(z.object({ id: z.uuid(), name: z.string().nullable() })).nullable(),
  tasks: z.array(
    z.object({
      id: z.uuid(),
      label: z.string(),
      status: z.enum(["open", "done"]),
      assignee: z.uuid().nullable(),
      assigneeName: z.string().nullable(),
      assigneeActive: z.boolean(),
    }),
  ),
});
export type OnboardingTaskList = z.infer<typeof onboardingTaskList>;
