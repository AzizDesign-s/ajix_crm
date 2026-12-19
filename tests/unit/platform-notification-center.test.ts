import { describe, expect, it } from "vitest";
import { notificationCenterCopy } from "@/features/platform/notification-center-copy";
import {
  platformNotificationLocale,
  platformTemplatePreview,
  platformTemplateRows,
} from "@/features/platform/notification-center-model";

describe("Platform Notification Center", () => {
  it("accepts the supported locale only", () => {
    expect(platformNotificationLocale.safeParse("ar").success).toBe(true);
    expect(platformNotificationLocale.safeParse("en").success).toBe(true);
    expect(platformNotificationLocale.safeParse("fr").success).toBe(false);
  });
  it("substitutes fixed preview data, not real links or inherited keys", () => {
    expect(platformTemplatePreview("Hello {{name}} {{ link }} {{constructor}} {{unknown}}")).toBe(
      "Hello Demo User [sample link] {{constructor}} {{unknown}}",
    );
  });
  it("keeps previews read-only and distinct from send or connection claims", () => {
    expect(notificationCenterCopy("en").templatesHelp).toContain("never sends");
    expect(
      platformTemplateRows.safeParse([{ template_key: "unrecognized", locale: "en", subject: null, body: "Hi" }])
        .success,
    ).toBe(false);
  });
});
