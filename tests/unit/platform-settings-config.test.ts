import { describe, expect, it } from "vitest";
import { billingDefaults, generalSettingsSchema, regionalConfig } from "@/features/platform/settings-config";

describe("Platform Settings", () => {
  const profile = {
    name: "AJIX CRM",
    company: "AJIX Technologies",
    website: "https://ajixtech.com",
    support_email: "support@example.test",
    trn: "",
    terms_url: "",
    privacy_url: "",
    dpa_url: "",
  };
  it("accepts approved HTTPS links, not script URLs or embedded credentials", () => {
    expect(generalSettingsSchema.safeParse(profile).success).toBe(true);
    for (const url of ["javascript:alert(1)", "http://example.test", "https://u:p@example.test"])
      expect(generalSettingsSchema.safeParse({ ...profile, website: url }).success).toBe(false);
  });
  it("preserves UAE defaults and accepts supported locale overrides", () => {
    expect(regionalConfig(null)).toEqual({
      default_currency: "AED",
      default_timezone: "Asia/Dubai",
      default_locale: "en",
    });
    expect(regionalConfig({ default_locale: "ar" }).default_locale).toBe("ar");
    expect(regionalConfig({ default_locale: "zz" }).default_locale).toBe("en");
  });
  it("rejects invalid business terms and keeps zero out of invoice defaults", () => {
    expect(billingDefaults({ invoice_due_days: 30 }).invoice_due_days).toBe(30);
    for (const value of [0, 366, 2.5, null])
      expect(billingDefaults({ invoice_due_days: value }).invoice_due_days).toBe(14);
  });
});
