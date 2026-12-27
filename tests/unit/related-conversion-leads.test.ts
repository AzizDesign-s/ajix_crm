import { describe, it, expect } from "vitest";
import {
  conversionLeadAccess,
  conversionLeadNamesVisible,
  conversionLeadProjection,
} from "@/features/crm/related-conversion-leads-model";
import type { WorkspaceContext } from "@/lib/permissions";
const ctx = {
  accessLevel: "write",
  modules: ["leads", "contacts", "companies"],
  role: { is_superuser: false },
  permissions: { "leads.read": "own", "contacts.read": "all", "companies.read": "all" },
  fieldPermissions: [],
} as unknown as WorkspaceContext;
const id = "13ed9338-bdd7-4fa4-b082-d27784c983cb";
describe("related historical conversion leads", () => {
  it("needs both readable modules/permissions and suppresses hidden relationship or parent ID", () => {
    expect(conversionLeadAccess(ctx, "contacts")).toBe(true);
    expect(conversionLeadAccess({ ...ctx, modules: ["contacts", "companies"] }, "contacts")).toBe(false);
    expect(
      conversionLeadAccess(
        { ...ctx, fieldPermissions: [{ entity: "contact", field: "source_lead_id", access: "hidden" }] },
        "contacts",
      ),
    ).toBe(false);
    expect(
      conversionLeadAccess(
        { ...ctx, fieldPermissions: [{ entity: "lead", field: "converted_company_id", access: "hidden" }] },
        "companies",
      ),
    ).toBe(false);
  });
  it("never displays names with any hidden dependency and does not expose unexpected raw data", () => {
    const hidden = { ...ctx, fieldPermissions: [{ entity: "lead", field: "first_name", access: "hidden" as const }] };
    expect(conversionLeadNamesVisible(hidden)).toBe(false);
    expect(
      conversionLeadProjection([{ lead_id: id, leads: { id, full_name: "Synthetic", email: "private" } }], false),
    ).toEqual([{ id, name: null }]);
  });
  it("rejects inconsistent, duplicate, malformed and over-bound relationship rows", () => {
    const row = { lead_id: id, leads: { id, full_name: "Synthetic" } };
    expect(conversionLeadProjection([row], true)).toEqual([{ id, name: "Synthetic" }]);
    expect(conversionLeadProjection([row, row], true)).toBeNull();
    expect(conversionLeadProjection([{ ...row, leads: { id: "wrong" } }], true)).toBeNull();
    expect(conversionLeadProjection(Array(7).fill(row), true)).toBeNull();
    expect(conversionLeadProjection([], true)).toEqual([]);
  });
});
