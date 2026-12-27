import { describe, expect, it } from "vitest";
import { recordCopyPath } from "@/components/shared/record-copy-model";

const id = "12345678-1234-4234-8234-123456789abc";
describe("record identity links", () => {
  it.each([
    ["lead", "leads"],
    ["contact", "contacts"],
    ["company", "companies"],
    ["deal", "deals"],
    ["quotation", "quotations"],
    ["product", "products"],
    ["activity", "activities"],
  ])("returns the localized canonical detail path for %s", (kind, route) => {
    expect(recordCopyPath("en", kind, id)).toBe("/en/app/" + route + "/" + id);
    expect(recordCopyPath("ar", kind, id)).toBe("/ar/app/" + route + "/" + id);
  });
  it("omits links when the locale, entity or identifier cannot be resolved", () => {
    expect(recordCopyPath("fr", "deal", id)).toBeNull();
    expect(recordCopyPath("en", "unknown", id)).toBeNull();
    expect(recordCopyPath("en", "deal", "not-a-record-id")).toBeNull();
  });
});
