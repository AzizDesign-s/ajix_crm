import { expect, it } from "vitest";
import { referenceTermInput } from "@/features/platform/reference-license-terms-model";
it("safely accepts whole minor units, zero and blanks but rejects fractional or excessive values", () => {
  const values = new FormData();
  for (const [key, value] of Object.entries({ license: "full", capacity: "0", monthly: "99", annual: "" }))
    values.set(key, value);
  const id = "00000000-0000-4000-8000-000000000001";
  expect(referenceTermInput(id, values)).toMatchObject({ p_capacity: 0, p_monthly_minor: 99, p_annual_minor: null });
  values.set("monthly", "1.25");
  expect(referenceTermInput(id, values)).toBeNull();
  values.set("monthly", "100000000000000");
  expect(referenceTermInput(id, values)).toBeNull();
  values.set("monthly", "0");
  values.set("capacity", "2147483648");
  expect(referenceTermInput(id, values)).toBeNull();
});
