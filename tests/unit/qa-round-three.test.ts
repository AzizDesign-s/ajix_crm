import { describe, expect, it } from "vitest";
import { customerQuotation } from "@/features/quotations/customer-response-model";
import { contactAfterCompany, contactsForCompany } from "@/features/quotations/contact-choice";
import { searchPages, searchWords } from "@/features/shell/search-pages-model";
import { normalizePhone, skippedColumns } from "@/lib/import";

describe("phone numbers from a spreadsheet", () => {
  it("stores UAE numbers the way the rest of the CRM does", () => {
    for (const written of [
      "0501234567",
      "050 123 4567",
      "501234567",
      "00971501234567",
      "971501234567",
      "+971 50 123 4567",
    ])
      expect(normalizePhone(written)).toBe("+971501234567");
  });
  it("leaves every other number as it was written", () => {
    for (const written of ["+44 20 7946 0958", "04 123 4567", "12345678"])
      expect(normalizePhone(written)).toBe(written);
  });
});

it("names the columns of a file that will not be imported", () => {
  expect(skippedColumns(["Name", "Nationality", " ", "Budget"], { Name: "full_name", Budget: "" })).toEqual([
    "Nationality",
    "Budget",
  ]);
});

describe("contacts on a quotation", () => {
  const contacts = [
    { value: "a", label: "Aisha", company_id: "one" },
    { value: "b", label: "Bilal", company_id: "two" },
    { value: "c", label: "Chen", company_id: null },
  ];
  it("offers the chosen company's people first and nobody from another company", () => {
    expect(contactsForCompany(contacts, "two", "").map((c) => c.value)).toEqual(["b", "c"]);
    expect(contactsForCompany(contacts, "", "")).toHaveLength(3);
  });
  it("keeps a saved contact visible even when it belongs elsewhere", () => {
    expect(contactsForCompany(contacts, "two", "a").map((c) => c.value)).toEqual(["b", "a", "c"]);
  });
  it("clears a contact of another company when the company changes", () => {
    expect(contactAfterCompany(contacts, "two", "a")).toBe("");
    expect(contactAfterCompany(contacts, "one", "a")).toBe("a");
    expect(contactAfterCompany(contacts, "two", "c")).toBe("c");
  });
});

describe("pages in the search", () => {
  const page = (path: string, tab = true) => ({ path, label: path, tab });
  const pages = searchPages(
    [
      {
        area: "/app/reports",
        label: "Reports",
        pages: [page("/app/reports/goals"), page("/app/reports/*"), page("/app/reports/x", false)],
      },
      { area: "/app/settings", label: "Settings", pages: [page("/app/settings/roles")] },
    ] as never,
    [
      { area: "/app/leads", href: "/app/leads/import", label: "Import leads" },
      { area: "/app/leads", href: "/app/leads/new", label: "New lead" },
      { area: "/app/reports", href: "/app/reports/goals", label: "Goals again" },
    ] as never,
    () => "Leads",
  );
  it("lists each page once and leaves settings and new-record forms to their own groups", () => {
    expect(pages.map((p) => p.href)).toEqual(["/app/reports/goals", "/app/leads/import"]);
  });
  it("finds a page by the words people use", () => {
    expect(searchWords("/app/reports/goals")).toContain("target");
    expect(searchWords("/app/billing?tab=x")).toContain("invoice");
  });
});

describe("the quotation a customer sees", () => {
  const quote = {
    quote_number: "QT-2026-00001",
    version_no: 1,
    title: "Fit-out",
    currency: "AED",
    organization: "Falcon Interiors",
    issue_date: "2026-12-30",
    valid_until: null,
    terms: null,
    customer_notes: null,
    subtotal: "100.00",
    discount_total: 0,
    tax_total: 5,
    total: 105,
    items: [
      {
        name: "Desk",
        description: null,
        quantity: 1,
        unit: null,
        unit_price: 100,
        discount_percent: 0,
        line_total: 100,
      },
    ],
  };
  it("is accepted when it holds only customer-facing fields", () => {
    expect(customerQuotation.parse(quote).subtotal).toBe(100);
  });
  it("is refused when anything internal comes with it", () => {
    expect(customerQuotation.safeParse({ ...quote, internal_notes: "Margin 40%" }).success).toBe(false);
    expect(customerQuotation.safeParse({ ...quote, items: [{ ...quote.items[0], cost_price: 60 }] }).success).toBe(
      false,
    );
  });
});
