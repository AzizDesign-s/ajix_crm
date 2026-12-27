import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MultiSelect } from "@/components/ui/controls";
import { FormField } from "@/components/ui/form-field";

describe("shared multiselect accessibility", () => {
  it("associates the visual label and validation message with the trigger", () => {
    const control = createElement(MultiSelect, {
      label: "Interests",
      placeholder: "Select interests",
      value: ["a"],
      options: [{ value: "a", label: "Architecture" }],
      onChange: () => undefined,
      disabled: true,
    });
    const html = renderToStaticMarkup(
      createElement(
        FormField,
        {
          label: "Interests",
          htmlFor: "interest-field",
          required: true,
          error: "Choose an interest",
        } as ComponentProps<typeof FormField>,
        control,
      ),
    );
    expect(html).toContain('for="interest-field"');
    expect(html).toContain('id="interest-field"');
    expect(html).toContain('data-invalid="true"');
    expect(html).toContain('aria-describedby="interest-field-error"');
    expect(html).toContain('id="interest-field-error"');
    expect(html).toContain('disabled=""');
    expect(html).toContain("Architecture");
  });
});
