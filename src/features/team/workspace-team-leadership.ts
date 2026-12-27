import { z } from "zod";

export const leadershipSchema = z.object({
  team: z.string(),
  current: z.boolean(),
  leader_id: z.uuid().nullable(),
  leader_name: z.string().nullable(),
  candidates: z.array(z.object({ id: z.uuid(), name: z.string().nullable() })).max(51),
});
export type Leadership = z.infer<typeof leadershipSchema>;
