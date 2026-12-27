import { expect, it } from "vitest";
import {
  companyClassificationChoices,
  COMPANY_CLASSIFICATION_SAMPLE_LIMIT,
  validCompanyClassification,
} from "@/lib/company-classification";
import { planWorkspaceExport } from "@/lib/workspace-export";

it("deduplicates authorized values, supports ordinary multilingual labels, and bounds the options", () => {
  const row = { industry: "Real Estate", segment: "شركات متوسطة" };
  expect(
    companyClassificationChoices(Array.from({ length: COMPANY_CLASSIFICATION_SAMPLE_LIMIT + 1 }, () => row)),
  ).toEqual({
    industry: [{ value: row.industry, label: row.industry }],
    segment: [{ value: row.segment, label: row.segment }],
    limited: true,
  });
  expect(validCompanyClassification("segment", "VIP / Partner")).toBe(true);
  expect(validCompanyClassification("segment", "invalid\nvalue")).toBe(false);
  expect(validCompanyClassification("segment", "A".repeat(81))).toBe(false);
});
it("keeps classified list and export values aligned and rejects hidden industry or segment", () => {
  const params = new URLSearchParams({ industry: "Real Estate", segment: "شركات متوسطة" });
  expect(planWorkspaceExport("companies", params, new Set(), "actor")).toMatchObject({
    filters: [
      ["segment", "segment", "شركات متوسطة"],
      ["industry", "industry", "Real Estate"],
    ],
  });
  expect(planWorkspaceExport("companies", params, new Set(["segment"]), "actor")).toEqual({ error: "forbidden" });
  expect(planWorkspaceExport("companies", params, new Set(["industry"]), "actor")).toEqual({ error: "forbidden" });
  expect(
    planWorkspaceExport("companies", new URLSearchParams({ segment: "A".repeat(81) }), new Set(), "actor"),
  ).toEqual({ error: "invalid" });
  expect(planWorkspaceExport("companies", new URLSearchParams({ q: "Estate" }), new Set(), "actor")).toMatchObject({
    search: ["name", "industry", "segment", "website"],
  });
});
