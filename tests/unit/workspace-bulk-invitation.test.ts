import { describe, expect, it } from "vitest";
import { parseBulkEmails } from "@/features/team/workspace-bulk-invitation";

describe("bulk invitations address input", () => {
  it("normalizes exact addresses per line and ignores blank lines", () => {
    expect(parseBulkEmails(" First@example.test\r\n\r\nsecond@example.test  ")).toEqual([
      "first@example.test",
      "second@example.test",
    ]);
  });
  it("rejects duplicates, names, separated lists and oversized batches", () => {
    expect(parseBulkEmails("A@example.test\na@example.test")).toBeNull();
    expect(parseBulkEmails("Name <person@example.test>")).toBeNull();
    expect(parseBulkEmails("a@example.test, b@example.test")).toBeNull();
    expect(parseBulkEmails(Array.from({ length: 21 }, (_, i) => `person${i}@example.test`).join("\n"))).toBeNull();
  });
});
