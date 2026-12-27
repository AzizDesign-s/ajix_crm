import { expect, it } from "vitest";
import {
  editableQuotationInternalNote,
  quotationInternalNote,
  quotationVersionPublicColumns,
} from "@/features/quotations/internal-note-model";
it("never adds internal notes to the raw version projection or to restricted edit payloads", () => {
  const raw = quotationVersionPublicColumns.split(",");
  expect(raw).toContain("customer_notes");
  expect(raw).not.toContain("internal_notes");
  expect(editableQuotationInternalNote("hidden", "not for this actor")).toEqual({});
  expect(editableQuotationInternalNote("read", "visible but read-only")).toEqual({});
  expect(editableQuotationInternalNote("edit", " new note ")).toEqual({ internal_notes: "new note" });
  expect(editableQuotationInternalNote("edit", "   ")).toEqual({ internal_notes: null });
  expect(quotationInternalNote.safeParse(null).success).toBe(false);
  expect(quotationInternalNote.parse({ note: "QA", canEdit: false })).toEqual({ note: "QA", canEdit: false });
});
