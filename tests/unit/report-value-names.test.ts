import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next-intl/server", async () => {
  const { createTranslator } = await import("next-intl");
  return {
    getTranslations: async ({ locale, namespace }: { locale: string; namespace: string }) =>
      createTranslator({
        locale,
        namespace: namespace as never,
        messages: JSON.parse(readFileSync(`src/messages/${locale}.json`, "utf8")),
      }),
  };
});
vi.mock("@/features/crm/lookups", () => ({
  getLeadStatuses: async () => [{ name: "New", name_ar: "جديد" }],
  getLeadSources: async () => [{ name: "Website", name_ar: null }],
  getAllPipelines: async () => [{ stages: [{ name: "Enquiry", name_ar: "استفسار" }] }],
}));

import { reportValueNames } from "@/features/reports/report-value-names";

describe("report value names", () => {
  it("replaces stored codes in both languages", async () => {
    const activities = await reportValueNames("activities", "org", "en");
    expect(activities("label", "follow_up")).toBe("Follow-up");
    const quotations = await reportValueNames("quotations", "org", "en");
    expect(quotations("internal_status", "pending_approval")).toBe("Pending approval");
    expect(quotations("customer_status", "not_sent")).toBe("Not sent");
    const wonLost = await reportValueNames("won_lost", "org", "ar");
    expect(wonLost("outcome", "won")).not.toMatch(/[a-z]/i);
  });

  it("uses Arabic names where the workspace has them", async () => {
    expect((await reportValueNames("leads_by_status", "org", "ar"))("label", "New")).toBe("جديد");
    expect((await reportValueNames("leads_by_status", "org", "en"))("label", "New")).toBe("New");
    expect((await reportValueNames("lead_sources", "org", "ar"))("label", "Website")).toBe("Website");
    expect((await reportValueNames("pipeline", "org", "ar"))("label", "Enquiry")).toBe("استفسار");
  });

  it("leaves names and unknown values alone", async () => {
    const people = await reportValueNames("sales_performance", "org", "ar");
    expect(people("label", "won")).toBe("won");
    expect(people("label", "Unassigned")).not.toBe("Unassigned");
    expect((await reportValueNames("quotations", "org", "en"))("internal_status", "future")).toBe("future");
  });
});
