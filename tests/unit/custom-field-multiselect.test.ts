import { describe, expect, it } from "vitest";
import {
  customFieldSpecs,
  customFieldValidationMessages,
  formatCustomFieldValue,
  validateCustomFields,
} from "@/lib/validation/custom-fields";
import type { CustomFieldDef } from "@/features/crm/lookups";
const def: CustomFieldDef = {
  id: "field",
  entity: "lead",
  key: "interests",
  label: "Interests",
  label_ar: null,
  field_type: "multiselect",
  options: ["A", "B", "C"],
  is_required: true,
};
describe("custom multiselect", () => {
  it("uses shared multiselect and persists an array of unique valid choices", () => {
    expect(customFieldSpecs([def], "en")[0]?.type).toBe("multiselect");
    expect(validateCustomFields([def], { interests: ["A", "B", "A"] })).toEqual({
      values: { interests: ["A", "B"] },
      errors: {},
    });
    expect(validateCustomFields([def], { interests: "A" })).toEqual({ values: { interests: ["A"] }, errors: {} });
  });
  it("rejects invalid or empty required selections and preserves omitted update fields", () => {
    expect(validateCustomFields([def], { interests: ["A", "secret"] }).errors).toHaveProperty(
      "custom_fields.interests",
    );
    expect(validateCustomFields([def], { interests: [] }).errors).toHaveProperty("custom_fields.interests");
    expect(validateCustomFields([def], undefined, { interests: ["A"] })).toEqual({
      values: { interests: ["A"] },
      errors: {},
    });
    expect(validateCustomFields([{ ...def, is_required: false }], { interests: [] }, { interests: ["A"] })).toEqual({
      values: {},
      errors: {},
    });
  });
});

it("formats custom selections and booleans in both locales", () => {
  expect(formatCustomFieldValue(["A", "B"], "en")).toBe("A, B");
  expect(formatCustomFieldValue(["A", "B"], "ar")).toBe("A، B");
  expect(formatCustomFieldValue(false, "ar")).toBe("لا");
  expect(formatCustomFieldValue({ invalid: true }, "en")).toBeNull();
});

it("uses the request-language validation dictionary for a rejected value", () => {
  const localized = {
    ...customFieldValidationMessages,
    multiple: "\u0627\u062e\u062a\u0631 \u062e\u064a\u0627\u0631\u0627\u062a \u0635\u062d\u064a\u062d\u0629",
  };
  expect(
    validateCustomFields([def], { interests: ["not-allowed"] }, {}, localized).errors["custom_fields.interests"],
  ).toBe(localized.multiple);
});
