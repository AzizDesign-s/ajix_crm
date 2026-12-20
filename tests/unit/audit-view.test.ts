import { describe, expect, it } from "vitest";
import { auditCsvColumns, auditCsvRows, auditQuery, auditResultSchema } from "@/features/platform/audit-view-model";
describe("platform audit projection", () => {
  it("allowlists scope and actor filters and bounds pagination", () => {
    const parsed = auditQuery({ scope: "bad", actor_type: "system", from: "2026-12-01", page: "10000" });
    expect(parsed.rpcParameters.scope).toBeNull();
    expect(parsed.rpcParameters.actor_type).toBe("system");
    expect(parsed.rpcParameters.offset).toBeLessThanOrEqual(100000);
    expect(parsed.invalidDate).toBe(false);
    expect(parsed.invalidFilters).toBe(true);
  });

  it("applies the same recognized filters from the page and CSV request", () => {
    const params = { scope: "organization", actor_type: "system", from: "2026-12-01", q: "configuration" };
    expect(auditQuery(new URLSearchParams(params)).rpcParameters).toEqual(auditQuery(params).rpcParameters);
    expect(auditQuery({ scope: "", actor_type: "" }).invalidFilters).toBe(false);
  });

  it("rejects unintentionally repeated filters instead of picking different values for page and CSV", () => {
    const page = { scope: ["platform", "organization"] };
    const csv = new URLSearchParams([
      ["scope", "platform"],
      ["scope", "organization"],
    ]);
    expect(auditQuery(page).invalidFilters).toBe(true);
    expect(auditQuery(csv).invalidFilters).toBe(true);
    expect(auditQuery({ actor_type: "unsupported" }).invalidFilters).toBe(true);
  });
  it("validates a single organization filter and preserves it in the RPC", () => {
    const id = "78fb8f23-5964-4128-b07b-d0f13efa286c";
    expect(auditQuery({ organization_id: id }).rpcParameters.organization_id).toBe(id);
    expect(auditQuery({ organization_id: "invalid" }).invalidOrganization).toBe(true);
    expect(auditQuery({ organization_id: "" }).invalidOrganization).toBe(true);
    expect(auditQuery({ organization_id: [id, id] }).invalidOrganization).toBe(true);
    expect(auditQuery({}).invalidOrganization).toBe(false);
  });
  it("rejects invalid or reversed dates while allowing same-day searches", () => {
    expect(auditQuery({ from: "2026-02-30" }).invalidDate).toBe(true);
    expect(auditQuery({ from: "2026-12-03", to: "2026-12-02" }).invalidDate).toBe(true);
    expect(auditQuery({ from: "2026-12-03", to: "2026-12-03" }).invalidDate).toBe(false);
  });
  it("drops unrecognized sensitive fields from the view model", () => {
    const id = "78fb8f23-5964-4128-b07b-d0f13efa286c";
    const parsed = auditResultSchema.parse({
      total: 1,
      rows: [
        {
          id,
          created_at: "2026-12-18T00:00:00Z",
          scope: "platform",
          action: "configuration.changed",
          entity_type: null,
          entity_id: null,
          actor_id: null,
          actor_type: "system",
          organization_name: null,
          has_organization: false,
          request_id: null,
          field_count: 4,
          ip_address: "127.0.0.1",
          changes: { private: "example" },
          summary: "private note",
        },
      ],
    });
    expect(parsed.rows[0]).not.toHaveProperty("ip_address");
    expect(parsed.rows[0]).not.toHaveProperty("changes");
    expect(parsed.rows[0]).not.toHaveProperty("summary");
    const rows = auditCsvRows(parsed.rows);
    expect(Object.keys(rows[0] ?? {})).toEqual([...auditCsvColumns]);
    expect(rows[0]).not.toHaveProperty("actor_id");
    expect(rows[0]).not.toHaveProperty("entity_id");
    expect(rows[0]).not.toHaveProperty("request_id");
  });
});
