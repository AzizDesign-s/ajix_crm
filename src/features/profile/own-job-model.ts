import { z } from "zod";
const text = z.string().nullable();
export const ownJob = z.object({
  job_title: text,
  role: z.string(),
  team: text,
  team_leader: text,
  department: text,
  department_head: text,
  branch: text,
  branch_manager: text,
  joined_at: text,
});
export const ownJobFields = [
  "job_title",
  "role",
  "team",
  "team_leader",
  "department",
  "department_head",
  "branch",
  "branch_manager",
] as const;
