import { z } from "zod";

/** A round-robin pool is the whole workspace (null) or exactly one team or department. */
export type AssignmentPool = { kind: "team" | "department"; id: string } | null;
export type AssignmentPoolOption = { kind: "team" | "department"; id: string; name: string };

export const assignmentPoolValue = (pool: AssignmentPool) => (pool ? `${pool.kind}:${pool.id}` : "");

/** Returns undefined for a malformed choice so it is never widened to the whole workspace. */
export function parseAssignmentPool(value: unknown): AssignmentPool | undefined {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "string") return undefined;
  const [kind, id, ...rest] = value.split(":");
  if ((kind !== "team" && kind !== "department") || rest.length || !z.uuid().safeParse(id).success) return undefined;
  return { kind, id: id! };
}

export const assignmentPoolArguments = (pool: NonNullable<AssignmentPool>) => ({
  p_team: pool.kind === "team" ? pool.id : null,
  p_department: pool.kind === "department" ? pool.id : null,
});

const units = z.array(z.object({ id: z.uuid(), name: z.string().min(1), archived_at: z.string().nullable() }));

/** Active teams then departments. A list that failed to load is reported, not shown as empty. */
export function assignmentPoolOptions(teams: unknown, departments: unknown) {
  const options: AssignmentPoolOption[] = [];
  let incomplete = false;
  for (const [kind, data] of [
    ["team", teams],
    ["department", departments],
  ] as const) {
    const parsed = units.safeParse(data);
    if (!parsed.success) incomplete = true;
    else
      options.push(
        ...parsed.data.filter((unit) => !unit.archived_at).map((unit) => ({ kind, id: unit.id, name: unit.name })),
      );
  }
  return { options, incomplete };
}
