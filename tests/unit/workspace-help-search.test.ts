import { describe, expect, it } from "vitest";
import {
  helpSearchRows,
  workspaceHelpSearchHref,
  workspaceHelpSearchLabel,
} from "@/features/support/workspace-help-search-model";
const id = "ebac49e3-ae8d-4346-9ac6-6f3d3ebbe51f";
describe("Help search navigation", () => {
  it("links only a validated exact article UUID and localizes the group label", () => {
    expect(workspaceHelpSearchHref(id)).toBe("/app/help?article=" + id);
    expect(workspaceHelpSearchHref("//example.invalid")).toBe("/app/help");
    expect(workspaceHelpSearchLabel("en")).not.toBe(workspaceHelpSearchLabel("ar"));
  });
  it("rejects extra fields, long excerpts, and overlimit responses", () => {
    const row = { id, label: "Customer Help", sublabel: "Exact suited excerpt" };
    expect(helpSearchRows.safeParse([row]).success).toBe(true);
    expect(helpSearchRows.safeParse([{ ...row, body_en: "not exposed" }]).success).toBe(false);
    expect(helpSearchRows.safeParse([{ ...row, sublabel: "x".repeat(141) }]).success).toBe(false);
    expect(helpSearchRows.safeParse(Array(6).fill(row)).success).toBe(false);
  });
});
