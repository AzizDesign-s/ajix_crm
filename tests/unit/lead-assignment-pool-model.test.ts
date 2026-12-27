import { describe, expect, it } from "vitest";
import {
  assignmentPoolArguments,
  assignmentPoolOptions,
  assignmentPoolValue,
  parseAssignmentPool,
} from "@/features/leads/assignment-pool-model";

const id = "219a8a4e-2137-43b9-a021-a361092ac733";
const other = "219a8a4e-2137-43b9-a021-a361092ac734";

describe("lead assignment pool", () => {
  it("round-trips one team or department and treats blank as the workspace", () => {
    for (const kind of ["team", "department"] as const)
      expect(parseAssignmentPool(assignmentPoolValue({ kind, id }))).toEqual({ kind, id });
    expect(parseAssignmentPool("")).toBeNull();
    expect(parseAssignmentPool(null)).toBeNull();
  });
  it("rejects malformed choices instead of widening them to the workspace", () => {
    for (const value of ["team", "team:", "team:bad", `branch:${id}`, `team:${id}:${other}`, id, 7])
      expect(parseAssignmentPool(value)).toBeUndefined();
  });
  it("sends exactly one unit", () => {
    expect(assignmentPoolArguments({ kind: "team", id })).toEqual({ p_team: id, p_department: null });
    expect(assignmentPoolArguments({ kind: "department", id })).toEqual({ p_team: null, p_department: id });
  });
  it("omits archived units and reports a failed list", () => {
    const unit = (value: string, archived_at: string | null = null) => ({ id: value, name: "Synthetic", archived_at });
    expect(assignmentPoolOptions([unit(id), unit(other, "2026-12-26")], [unit(other)])).toEqual({
      options: [
        { kind: "team", id, name: "Synthetic" },
        { kind: "department", id: other, name: "Synthetic" },
      ],
      incomplete: false,
    });
    expect(assignmentPoolOptions([unit(id)], null)).toEqual({
      options: [{ kind: "team", id, name: "Synthetic" }],
      incomplete: true,
    });
  });
});
