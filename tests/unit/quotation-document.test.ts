import { describe, expect, it, vi } from "vitest";
import {
  quotationLogoPath,
  quotationPdfFilename,
  quotationPdfHref,
  quotationPdfDate,
  quotationPdfVersion,
  quotationPricingVisible,
} from "@/features/quotations/pdf-model";
import type { WorkspaceContext } from "@/lib/permissions";
vi.mock("server-only", () => ({}));
const a = "78fb8f23-5964-4128-b07b-d0f13efa286c";
const b = "78fb8f23-5964-4128-b07b-d0f13efa286d";
describe("quotation document", () => {
  it("does not substitute the current version for invalid or repeated explicit version input", () => {
    expect(quotationPdfVersion(a, [])).toBe(a);
    expect(quotationPdfVersion(a, [b])).toBe(b);
    expect(quotationPdfVersion(a, [a, b])).toBeNull();
    expect(quotationPdfVersion(a, ["invalid"])).toBeNull();
  });
  it("pins each bilingual PDF preview and download to the exact displayed version", () => {
    expect(quotationPdfHref(a, b, "ar", true)).toBe(`/api/quotations/${a}/pdf?version=${b}&locale=ar&inline=1`);
    expect(quotationPdfHref(a, b, "en")).toBe(`/api/quotations/${a}/pdf?version=${b}&locale=en`);
    expect(() => quotationPdfHref(a, "invalid", "en", true)).toThrow();
  });
  it("uses unambiguous civil dates in Arabic PDFs without changing the English display", () => {
    expect(quotationPdfDate("2026-12-24", "ar")).toBe("2026-12-24");
    expect(quotationPdfDate("2026-02-30", "ar")).toBe("-");
    expect(quotationPdfDate(null, "ar")).toBe("-");
    expect(quotationPdfDate("2026-12-24", "en")).toBe("24 Dec 2026");
  });
  it("uses only the workspace own uploaded logo and a safe file name", () => {
    expect(quotationLogoPath(a, a + "/logo-123.webp")).toBe(a + "/logo-123.webp");
    expect(quotationLogoPath(a, b + "/logo-123.webp")).toBeNull();
    expect(quotationLogoPath(a, a + "/../logo-123.webp")).toBeNull();
    expect(quotationPdfFilename("Unsafe / quote", 2)).toBe("Unsafe___quote-v2.pdf");
  });
  it("denies pricing-hidden roles before rendering", () => {
    const role = { is_superuser: false } as WorkspaceContext["role"];
    expect(
      quotationPricingVisible({
        role,
        fieldPermissions: [{ entity: "product", field: "unit_price", access: "hidden" }],
      }),
    ).toBe(false);
    expect(
      quotationPricingVisible({ role, fieldPermissions: [{ entity: "deal", field: "value", access: "hidden" }] }),
    ).toBe(false);
    expect(quotationPricingVisible({ role, fieldPermissions: [] })).toBe(true);
  });
  it("renders synthetic English and Arabic using the shared document treatment", async () => {
    const { renderPdf } = await import("@/lib/pdf/document");
    for (const locale of ["en", "ar"] as const) {
      const label = locale === "ar" ? "عرض سعر" : "Quotation";
      const pdf = await renderPdf({
        locale,
        treatment: "quotation",
        title: label,
        number: "TEST-001",
        issuer: { name: "Fictional QA", lines: [] },
        recipient: { label, name: "Example", lines: [] },
        meta: [],
        headers: { item: label, qty: "Qty", unitPrice: "Unit price", discount: "Discount", tax: "Tax", total: "Total" },
        lines: [],
        totals: [{ label, value: "AED 0.00", strong: true }],
        sections: [],
        footer: "TEST-001",
      });
      expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    }
  });
});
