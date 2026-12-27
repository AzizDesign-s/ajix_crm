import { expect, it } from "vitest";
import {
  documentSearch,
  documentExactId,
  documentSearchPattern,
  documentListHref,
} from "@/features/records/workspace-document-search";
it("validates literal filename search and exact attachment identifiers", () => {
  expect(documentSearch(["report", "invoice"])).toBeNull();
  expect(documentSearch("    ")).toBe("");
  expect(documentSearch(" a ")).toBeNull();
  expect(documentSearch(" invoice.pdf ")).toBe("invoice.pdf");
  expect(documentSearchPattern("100%_file")).toBe("%100\\%\\_file%");
  expect(documentExactId("forged")).toBeNull();
  const id = "00000000-0000-4000-8000-000000000001";
  expect(documentExactId(id)).toBe(id);
  expect(documentListHref(1, "", id)).toBe("/app/documents?document=" + id);
  expect(documentListHref(2, "test file", "")).toBe("/app/documents?page=2&q=test+file");
});
