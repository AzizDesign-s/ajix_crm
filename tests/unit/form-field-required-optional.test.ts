import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FormField } from "@/components/ui/form-field";

function render(required: boolean, optionalLabel: string) {
  return renderToStaticMarkup(
    createElement(
      FormField,
      { label: "Description", htmlFor: "description", required, optionalLabel } as ComponentProps<typeof FormField>,
      createElement("input", { type: "text" }),
    ),
  );
}

describe("shared form requirement labels", () => {
  it("shows an explicit localized optional label on an optional control", () => {
    const html = render(false, "Optional");
    expect(html).toContain("(Optional)");
    expect(html).toContain('for="description"');
    expect(html).not.toContain(' required=""');
  });
  it("marks mandatory controls without showing the optional label", () => {
    const html = render(true, "Optional");
    expect(html).toContain(' required=""');
    expect(html).not.toContain("(Optional)");
  });
});
