import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { RecordCopyActions } from "@/components/shared/record-copy-actions";

vi.mock("next-intl", () => ({
  useLocale: () => "en",
  useTranslations: () => (key: string) => (key === "title" ? "Copy record reference" : key),
}));

const id = "12345678-1234-4234-8234-123456789abc";

describe("record copy control", () => {
  it("renders a named button for a known record reference", () => {
    const markup = renderToStaticMarkup(createElement(RecordCopyActions, { kind: "deal", id }));
    expect(markup).toContain('aria-label="Copy record reference"');
    expect(markup).toContain('type="button"');
  });
  it("does not render a control for an unresolved reference", () => {
    expect(renderToStaticMarkup(createElement(RecordCopyActions, { kind: "unknown", id }))).toBe("");
  });
});
