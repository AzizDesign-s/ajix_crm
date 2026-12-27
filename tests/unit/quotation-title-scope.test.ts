import { expect, it } from "vitest";
import {
  quotationContentVisible,
  quotationPricingVisible,
  quotationTitleEditable,
} from "@/features/quotations/pdf-model";
const role = { id: "qa", key: "qa", name: "QA role", rank: 10, is_superuser: false };
it("separates hidden-title summary and PDF protection from monetary report access", () => {
  const hidden = { role, fieldPermissions: [{ entity: "quotation", field: "title", access: "hidden" as const }] };
  expect(quotationContentVisible(hidden)).toBe(false);
  expect(quotationPricingVisible(hidden)).toBe(true);
  expect(quotationTitleEditable(hidden)).toBe(false);
  const read = { role, fieldPermissions: [{ entity: "quotation", field: "title", access: "read" as const }] };
  expect(quotationContentVisible(read)).toBe(true);
  expect(quotationTitleEditable(read)).toBe(false);
  expect(quotationTitleEditable({ role, fieldPermissions: [] })).toBe(true);
});
