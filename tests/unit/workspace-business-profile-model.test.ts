import { describe, expect, it } from "vitest";
import {
  businessLicenseDate,
  businessProfileInput,
  businessProfileSnapshot,
} from "@/features/settings/workspace-business-profile-model";

describe("private business profile revision and license expiry", () => {
  it("accepts true ISO calendar dates inclusively and rejects normalized or impossible dates", () => {
    expect(businessLicenseDate.safeParse("2028-02-29").success).toBe(true);
    for (const bad of ["2027-02-29", "2030-04-31", "2030-5-01", "0000-08-01", "31/03/2027", "2027-03-31T00:00:00Z"])
      expect(businessLicenseDate.safeParse(bad).success).toBe(false);
  });
  it("does not project arbitrary private fields and requires an exact nonnegative revision", () => {
    expect(
      businessProfileSnapshot.parse({
        details: { trade_license_authority: "Authority", internal_note: "secret" },
        revision: 1,
      }),
    ).toEqual({ details: { trade_license_authority: "Authority" }, revision: 1 });
    const input = {
      legal_name: "",
      business_type: "",
      company_size: "",
      trade_license_number: "",
      trade_license_authority: "",
      trade_license_expiry: "",
      billing_address: "",
    };
    expect(businessProfileInput.safeParse({ ...input, revision: "" }).success).toBe(false);
    expect(businessProfileInput.safeParse({ ...input, revision: "01" }).success).toBe(false);
    expect(businessProfileInput.parse({ ...input, revision: "5" }).revision).toBe(5);
  });
});

describe("optional administrative locations", () => {
  const base = {
    legal_name: "",
    business_type: "",
    company_size: "",
    trade_license_number: "",
    trade_license_authority: "",
    trade_license_expiry: "",
    billing_address: "",
    revision: "2",
  };
  it("accepts trimmed international country and emirate or region without requiring either", () => {
    expect(businessProfileInput.parse({ ...base, country: " UAE ", emirate_region: " Dubai " })).toMatchObject({
      country: "UAE",
      emirate_region: "Dubai",
    });
    expect(businessProfileInput.parse(base)).not.toHaveProperty("country");
    expect(businessProfileInput.parse({ ...base, country: "India", emirate_region: "Tamil Nadu" })).toMatchObject({
      country: "India",
      emirate_region: "Tamil Nadu",
    });
  });
  it("limits both fields and allows explicit clearing", () => {
    expect(businessProfileInput.safeParse({ ...base, country: "x".repeat(101) }).success).toBe(false);
    expect(businessProfileInput.safeParse({ ...base, emirate_region: 42 }).success).toBe(false);
    expect(businessProfileInput.parse({ ...base, country: "", emirate_region: "" })).toMatchObject({
      country: "",
      emirate_region: "",
    });
    expect(
      businessProfileSnapshot.parse({ details: { country: "UAE", emirate_region: "Dubai" }, revision: 2 }),
    ).toEqual({ details: { country: "UAE", emirate_region: "Dubai" }, revision: 2 });
  });
});
