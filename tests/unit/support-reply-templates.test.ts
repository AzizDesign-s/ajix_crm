import { describe, expect, it } from "vitest";
import { appendSupportReply, supportReplyTemplates } from "@/features/support/reply-templates";

describe("support reply templates", () => {
  it("appends rather than overwriting existing draft text", () => {
    expect(appendSupportReply("Existing content  ", "Suggested text")).toBe("Existing content\n\nSuggested text");
    expect(appendSupportReply("", "Suggested text")).toBe("Suggested text");
  });
  it("retains the existing draft if the combined text exceeds the reply limit", () => {
    const draft = "x".repeat(9999);
    expect(appendSupportReply(draft, "test")).toBe(draft);
  });
  it("offers translated text for every template", () => {
    const en = supportReplyTemplates("en").items;
    const ar = supportReplyTemplates("ar").items;
    expect(ar.map((item) => item.id)).toEqual(en.map((item) => item.id));
    for (const item of ar) expect(item.body).toMatch(/[\u0600-\u06ff]/);
  });
});
