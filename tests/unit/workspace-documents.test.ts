import { describe, expect, it } from "vitest";
import type { WorkspaceContext } from "@/lib/permissions";
import {
  availableDocumentKinds,
  documentKind,
  documentPage,
  documentParentFilter,
} from "@/features/records/workspace-documents";

describe("workspace documents directory", () => {
  const ctx = {
    role: { is_superuser: false },
    modules: ["leads", "quotations"],
    accessLevel: "read",
    permissions: { "leads.read": "own", "quotations.approve": "team", "contacts.read": "all" },
  } as unknown as WorkspaceContext;

  it("includes only enabled parent modules readable by the actor", () => {
    expect(availableDocumentKinds(ctx)).toEqual(["lead", "quotation"]);
    expect(availableDocumentKinds({ ...ctx, accessLevel: "none" })).toEqual([]);
    expect(availableDocumentKinds({ ...ctx, permissions: { "leads.update": "all" } })).toEqual([]);
    expect(documentParentFilter(["quotation"])).toBe("quotation_id.not.is.null");
  });

  it("bounds page input and does not label malformed multi-parent metadata", () => {
    expect(documentPage("999")).toBe(500);
    expect(documentPage("0")).toBe(1);
    expect(documentPage("18junk")).toBe(1);
    expect(documentPage("18")).toBe(18);
    expect(documentKind({ deal_id: "deal" })).toBe("deal");
    expect(documentKind({ deal_id: "deal", lead_id: "lead" })).toBeNull();
  });
});
