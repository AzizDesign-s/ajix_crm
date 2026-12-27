import { z } from "zod";

const roles = z.array(z.object({ id: z.uuid(), name: z.string() }).strict()).max(500);
export const stageAccessSchema = z
  .object({
    closed: z.array(z.uuid()),
    /** Stage id to the roles that may enter it. An empty list leaves full-access roles only. */
    limits: z.record(z.uuid(), z.array(z.uuid())).nullable(),
    roles: roles.nullable(),
  })
  .strict();
export type StageAccess = z.infer<typeof stageAccessSchema>;

/** Stages this person may move a deal into. The database refuses the others in any case. */
export function enterableStages<T extends { id: string }>(stages: T[], closed: readonly string[]) {
  return stages.filter((stage) => !closed.includes(stage.id));
}
