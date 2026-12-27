import { describe, expect, it } from "vitest";
import { importCompanyIndex, resolveImportCompany } from "@/features/imports/company-link";

describe("contact import association", () => {
  it("resolves exactly one active accessible company case-insensitively and ignores absent values", () => {
    const index = importCompanyIndex([
      { id: "one", name: " Example Company " },
      { id: "two", name: "Another" },
    ]);
    expect(resolveImportCompany("EXAMPLE company", index)).toEqual({ ok: true, id: "one" });
    expect(resolveImportCompany("", index)).toEqual({ ok: true, id: null });
    expect(resolveImportCompany(undefined, null)).toEqual({ ok: true, id: null });
  });
  it("rejects archived/missing/ambiguous matches and incomplete directories, rather than clearing links", () => {
    const index = importCompanyIndex([
      { id: "one", name: "Example" },
      { id: "two", name: "example" },
    ]);
    expect(resolveImportCompany("example", index)).toEqual({ ok: false });
    expect(resolveImportCompany("Archived name", index)).toEqual({ ok: false });
    expect(resolveImportCompany("Example", null)).toEqual({ ok: false });
  });
});
