import { describe, expect, it } from "vitest";
import { resolveOptimusColumns } from "@/components/platform/optimus-table-model";
import { optimusTableSyncState, preferredTableLayout } from "@/components/platform/optimus-table-sync-model";

describe("Optimus synced table preferences", () => {
  it.each([
    ["organizations", "organization", "storage"],
    ["billing", "invoice", "balance"],
    ["subscriptions", "workspace", "amount"],
    ["audit", "action", "actor"],
  ] as const)("accepts view-only columns for %s and rejects hiding required names", (area, required, optional) => {
    const schema = optimusTableSyncState(area);
    const state = { revision: 0, layout: { order: [required, optional], hidden: [], pinned: optional } };
    expect(schema.safeParse(state).success).toBe(true);
    expect(schema.safeParse({ ...state, layout: { ...state.layout, hidden: [required] } }).success).toBe(false);
    expect(schema.safeParse({ ...state, layout: { ...state.layout, q: "private search" } }).success).toBe(false);
  });
  it("does not restore organization subscription columns that the server omitted", () => {
    const columns = [{ key: "organization", required: true }, { key: "status" }];
    const source = JSON.stringify({ order: ["package", "status", "subscription"], hidden: [], pinned: "package" });
    const rendered = resolveOptimusColumns(columns, source);
    expect(rendered.order).toEqual(["status", "organization"]);
    expect(rendered.pinned).toBeNull();
    expect(rendered.all.has("package")).toBe(false);
  });
  it("supports all eight Billing columns", () => {
    expect(
      optimusTableSyncState("billing").safeParse({
        revision: 0,
        layout: {
          order: ["invoice", "workspace", "status", "total", "balance", "issue", "due", "actions"],
          hidden: [],
          pinned: null,
        },
      }).success,
    ).toBe(true);
  });
  it("keeps browser overrides and existing legacy preferences when sync is unavailable", () => {
    expect(preferredTableLayout("browser", "legacy", { revision: 1, layout: { pinned: "status" } })).toBe("browser");
    expect(preferredTableLayout("", "legacy", { revision: 0, layout: {} })).toBe("legacy");
    expect(preferredTableLayout("", "legacy", undefined)).toBe("legacy");
    expect(preferredTableLayout("", "legacy", { revision: 1, layout: { pinned: "status" } })).toBe(
      '{"pinned":"status"}',
    );
  });
  it("permits only known visible or pinned columns and no metadata", () => {
    const valid = { revision: 1, layout: { order: ["module", "status"], hidden: [], pinned: "status" } };
    const schema = optimusTableSyncState("modules");
    expect(schema.safeParse(valid).success).toBe(true);
    expect(schema.safeParse({ ...valid, user_id: "nobody" }).success).toBe(false);
    expect(schema.safeParse({ ...valid, layout: { ...valid.layout, hidden: ["module"] } }).success).toBe(false);
    expect(schema.safeParse({ ...valid, layout: { ...valid.layout, hidden: ["status"] } }).success).toBe(false);
    expect(schema.safeParse({ ...valid, layout: { ...valid.layout, order: ["private search"] } }).success).toBe(false);
    expect(optimusTableSyncState("announcements").safeParse(valid).success).toBe(false);
  });
});
