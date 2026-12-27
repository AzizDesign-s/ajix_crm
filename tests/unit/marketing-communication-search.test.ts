import { expect, it } from "vitest";
import { filterEmailHistory } from "@/features/communication/email-history-filter-model";
import { attributionVisibleTotal } from "@/features/marketing/workspace-utm-attribution-model";
it("searches only already-visible subject and recipient rows and groups pending statuses", () => {
  const rows = [
    { subject: "QA Lead", to_email: "first@example.test", status: "failed" },
    { subject: "QA Other", to_email: "second@example.test", status: "not_configured" },
    { subject: "Pending", to_email: "other@example.test", status: "unknown" },
    { subject: "Queued", to_email: "other@example.test", status: "queued" },
  ];
  expect(filterEmailHistory(rows, "LEAD", "failed")).toEqual([rows[0]]);
  expect(filterEmailHistory(rows, "SECOND@EXAMPLE", "")).toEqual([rows[1]]);
  expect(filterEmailHistory(rows, "", "pending")).toEqual(rows.slice(2));
  expect(filterEmailHistory(rows, "unknown private raw body", "")).toEqual([]);
  expect(filterEmailHistory(rows, "", "invalid")).toEqual(rows);
});
it("totals just the bounded attribution groups returned by the authorized projection", () => {
  expect(attributionVisibleTotal([{ count: 2 }, { count: 5 }, { count: 1 }])).toBe(8);
  expect(attributionVisibleTotal([])).toBe(0);
});
