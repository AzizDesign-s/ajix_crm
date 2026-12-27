import { companySchema } from "@/lib/validation/schemas";
import { expect, it } from "vitest";
import {
  companyAddressAccess,
  companyAddressDefaults,
  companyAddressDisplay,
  mergeCompanyAddresses,
} from "@/features/contacts/company-addresses-model";
import type { WorkspaceContext } from "@/lib/permissions";

const ctx = { role: { is_superuser: false }, fieldPermissions: [] } as unknown as WorkspaceContext;
it("groups underlying address and alias permissions without bypass", () => {
  expect(companyAddressAccess(ctx)).toBe("edit");
  expect(
    companyAddressAccess({
      ...ctx,
      fieldPermissions: [{ entity: "company", field: "billing_address", access: "read" }],
    }),
  ).toBe("read");
  expect(
    companyAddressAccess({ ...ctx, fieldPermissions: [{ entity: "company", field: "addresses", access: "hidden" }] }),
  ).toBe("hidden");
});
it("edits only supplied types and keeps existing and unknown secondary metadata", () => {
  const existing = [
    { label: "Primary", line1: "Old", city: "Dubai", country: "UAE", custom: "keep" },
    { label: "Billing", line1: "Invoice" },
    { label: "Other", line1: "Legacy", extra: 9 },
  ];
  const result = mergeCompanyAddresses(
    existing,
    { address: "New", shipping_address: "Dispatch" },
    { address: "New", shipping_address: "Dispatch" },
  );
  expect(result).toEqual([
    { ...existing[0], line1: "New" },
    existing[1],
    existing[2],
    { label: "Shipping", line1: "Dispatch" },
  ]);
  expect(companyAddressDefaults(result)).toMatchObject({
    address: "New",
    billing_address: "Invoice",
    shipping_address: "Dispatch",
  });
  expect(companyAddressDisplay(result)).toEqual([
    { key: 0, kind: "Primary", label: "Primary", value: "New, Dubai, UAE" },
    { key: 1, kind: "Billing", label: "Billing", value: "Invoice" },
    { key: 2, kind: undefined, label: "Other", value: "Legacy" },
    { key: 3, kind: "Shipping", label: "Shipping", value: "Dispatch" },
  ]);
  expect(
    mergeCompanyAddresses(
      result,
      { billing_address: undefined, billing_city: undefined, billing_country: undefined },
      { billing_address: "", billing_city: "", billing_country: "" },
    ),
  ).not.toContainEqual(existing[1]);
});
it("does not invent an address or overwrite ambiguous/malformed existing values", () => {
  expect(mergeCompanyAddresses([], {}, {})).toEqual([]);
  expect(
    mergeCompanyAddresses(
      [
        { label: "Billing", line1: "A" },
        { label: "Billing", line1: "B" },
      ],
      { billing_address: "C" },
      { billing_address: "C" },
    ),
  ).toBeNull();
  expect(
    companyAddressDefaults([
      { label: "Shipping", line1: "A" },
      { label: "Shipping", line1: "B" },
    ]),
  ).toBeNull();
  expect(mergeCompanyAddresses("legacy", { address: "A" }, { address: "A" })).toBeNull();
});

it("preserves explicit empty address form inputs for a deliberate clear", () => {
  const parsed = companySchema.parse({ name: "Test", shipping_address: "", shipping_city: "", shipping_country: "" });
  expect(parsed).toMatchObject({ shipping_address: "", shipping_city: "", shipping_country: "" });
  expect(
    mergeCompanyAddresses([{ label: "Shipping", line1: "Old", city: "Dubai", country: "UAE" }], parsed, parsed),
  ).toEqual([]);
});
