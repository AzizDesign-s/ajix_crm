import { describe, expect, it } from "vitest";
import { selectSingleAttachment } from "@/features/records/workspace-attachment-selection";

describe("record attachment selection", () => {
  it("accepts exactly one selected or dropped file", () => {
    const file = { name: "example.pdf" };
    expect(selectSingleAttachment({ 0: file, length: 1 })).toEqual({ kind: "selected", file });
  });
  it("does not silently upload a subset of multiple files", () => {
    expect(selectSingleAttachment([{}, {}])).toEqual({ kind: "multiple" });
  });
  it("treats an empty or missing selection as no file", () => {
    expect(selectSingleAttachment([])).toEqual({ kind: "none" });
    expect(selectSingleAttachment({ length: 1 })).toEqual({ kind: "none" });
  });
});
