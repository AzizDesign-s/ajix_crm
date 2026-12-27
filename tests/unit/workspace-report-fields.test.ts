import { describe, expect, it } from "vitest";
import {
  leadSourceFieldsVisible,
  reportFieldsAllowed,
  reportUsesLeadSourceFilter,
} from "@/features/reports/field-visibility";
const context = {
  role: { id: "r", name: "Standard", key: "standard", rank: 1, is_superuser: false },
  fieldPermissions: [
    { entity: "deal", field: "value", access: "hidden" as const },
    { entity: "lead", field: "owner_id", access: "hidden" as const },
  ],
};
describe("report field access", () => {
  it("blocks monetary and hidden-owner reports while allowing normal lead counts", () => {
    expect(reportFieldsAllowed(context, "pipeline")).toBe(false);
    expect(reportFieldsAllowed(context, "team_performance")).toBe(false);
    expect(reportFieldsAllowed(context, "lead_sources", true)).toBe(false);
    expect(reportFieldsAllowed(context, "lead_sources")).toBe(true);
    expect(reportFieldsAllowed({ ...context, role: { ...context.role, is_superuser: true } }, "pipeline")).toBe(true);
  });
});

it("does not offer a hidden loss-reason report or CSV, but leaves other reports and view-only unchanged", () => {
  const fields = [{ entity: "deal", field: "lost_reason", access: "hidden" as const }];
  expect(reportFieldsAllowed({ ...context, fieldPermissions: fields }, "won_lost")).toBe(false);
  expect(reportFieldsAllowed({ ...context, fieldPermissions: fields }, "sales_performance")).toBe(true);
  expect(reportFieldsAllowed({ ...context, fieldPermissions: [{ ...fields[0]!, access: "read" }] }, "won_lost")).toBe(
    true,
  );
});

it.each(["source_id", "source", "source_key", "source_name"])(
  "never reveals hidden %s through source grouping or filters",
  (field) => {
    const hidden = { ...context, fieldPermissions: [{ entity: "lead", field, access: "hidden" as const }] };
    expect(leadSourceFieldsVisible(hidden)).toBe(false);
    expect(reportFieldsAllowed(hidden, "lead_sources")).toBe(false);
    for (const kind of ["leads_by_status", "conversion"]) {
      expect(reportUsesLeadSourceFilter(kind)).toBe(true);
      expect(reportFieldsAllowed(hidden, kind, false, true)).toBe(false);
      expect(reportFieldsAllowed(hidden, kind)).toBe(true);
    }
    expect(reportUsesLeadSourceFilter("lead_sources")).toBe(false);
    expect(reportFieldsAllowed(hidden, "activities", false, true)).toBe(true);
    const read = { ...hidden, fieldPermissions: [{ ...hidden.fieldPermissions[0]!, access: "read" as const }] };
    expect(leadSourceFieldsVisible(read)).toBe(true);
    expect(reportFieldsAllowed(read, "lead_sources")).toBe(true);
    expect(reportFieldsAllowed(read, "conversion", false, true)).toBe(true);
    expect(leadSourceFieldsVisible({ ...hidden, role: { ...hidden.role, is_superuser: true } })).toBe(true);
  },
);
