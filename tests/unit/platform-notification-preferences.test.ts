import { describe, expect, it } from "vitest";
import { inboxRowsSchema, inputSchema, settingsSchema } from "@/features/platform/notification-preferences-model";

describe("platform notification preferences", () => {
  it("keeps an explicit false distinct from inheriting the defaults", () => {
    expect(inputSchema.parse({ scope: "personal", read: false, preview: null })).toEqual({
      scope: "personal",
      read: false,
      preview: null,
    });
    expect(
      settingsSchema.parse({ default_read: true, default_preview: false, personal_read: null, personal_preview: true })
        .personal_preview,
    ).toBe(true);
  });
  it("requires explicit platform defaults and accepts redacted previews", () => {
    expect(inputSchema.safeParse({ scope: "default", read: null, preview: true }).success).toBe(false);
    expect(
      inboxRowsSchema.safeParse([
        { id: "demo", title: "Example", body: null, link: null, created_at: "2026-12-18", read_at: null },
      ]).success,
    ).toBe(true);
  });
});
