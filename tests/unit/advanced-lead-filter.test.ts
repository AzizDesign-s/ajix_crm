import { expect, it } from "vitest";
import {
  hasLeadAdvancedFilter,
  leadAdvancedExpression,
  parseLeadAdvancedFilter,
  setLeadAdvancedFilter,
} from "@/features/leads/advanced-lead-filter-model";

const id = "00000000-0000-4000-8000-000000000001";
const rules = { status: [id], priority: true };
const params = (mode: string) => new URLSearchParams({ leadMatch: mode, leadStatus: id, leadPriority: "high" });

it("builds one nested boolean group before pagination, leaving existing search an additional constraint", () => {
  const all = parseLeadAdvancedFilter(params("all"), rules);
  const any = parseLeadAdvancedFilter(params("any"), rules);
  expect(all.ok && leadAdvancedExpression(all.group)).toBe("and(status_id.eq." + id + ",priority.eq.high)");
  expect(any.ok && leadAdvancedExpression(any.group, "full_name.ilike.%Dune%")).toBe(
    "and(or(status_id.eq." + id + ",priority.eq.high),or(full_name.ilike.%Dune%))",
  );
});

it("rejects permission-hidden fields, unrecognized statuses, duplicates and arbitrary operators", () => {
  expect(parseLeadAdvancedFilter(params("xor"), rules).ok).toBe(false);
  expect(parseLeadAdvancedFilter(params("all"), { ...rules, status: [] }).ok).toBe(false);
  expect(parseLeadAdvancedFilter(params("any"), { ...rules, priority: false }).ok).toBe(false);
  const bad = params("all");
  bad.set("leadPriority", "high),or(deleted_at.is.null");
  expect(parseLeadAdvancedFilter(bad, rules).ok).toBe(false);
  const dup = params("all");
  dup.append("leadStatus", id);
  expect(parseLeadAdvancedFilter(dup, rules).ok).toBe(false);
  expect(parseLeadAdvancedFilter(new URLSearchParams("leadMatch=all"), rules).ok).toBe(false);
  expect(parseLeadAdvancedFilter(new URLSearchParams(), rules).ok).toBe(true);
});

it("sets/clears only the group and page without changing named or simple filters", () => {
  const initial = "status=simple&priority=low&q=test&sort=created_at&dir=desc&page=5";
  const applied = setLeadAdvancedFilter(initial, { mode: "any", status: id, priority: "high" });
  expect(hasLeadAdvancedFilter(new URLSearchParams(applied))).toBe(true);
  const cleared = setLeadAdvancedFilter(applied);
  expect(hasLeadAdvancedFilter(new URLSearchParams(cleared))).toBe(false);
  expect(cleared).toBe("status=simple&priority=low&q=test&sort=created_at&dir=desc&page=1");
});
