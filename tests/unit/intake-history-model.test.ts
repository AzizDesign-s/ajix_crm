import { expect, it } from "vitest";
import { recentIntakeFilter, intakeStatuses } from "@/features/marketing/intake-history-model";
it("filters only the bounded returned metadata, never invents events or accepts unknown status", () => {
  const rows = intakeStatuses.map((status, i) => ({ status, i }));
  expect(recentIntakeFilter(rows, "failed")).toEqual([{ status: "failed", i: 2 }]);
  expect(recentIntakeFilter(rows, "unknown")).toEqual(rows);
  expect(recentIntakeFilter(rows, undefined)).toEqual(rows);
  expect(recentIntakeFilter(rows.slice(0, 2), "rejected")).toEqual([]);
});
