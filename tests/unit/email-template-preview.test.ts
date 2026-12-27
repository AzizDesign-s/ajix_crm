import { expect, test } from "vitest";
import { replaceTemplateTokens } from "@/lib/email/template-tokens";

test("plain text substitutes only provided variables and preserves draft spacing", () => {
  expect(replaceTemplateTokens("Hello {{ first_name }}\n{{ unknown }}", { first_name: "Noor" })).toBe("Hello Noor\n");
});
test("untrusted markup stays plain text and transforms are optional for HTML rendering", () => {
  expect(replaceTemplateTokens("<script>{{first_name}}</script>", { first_name: "<b>text</b>" })).toBe(
    "<script><b>text</b></script>",
  );
  expect(
    replaceTemplateTokens("{{first_name}} {{constructor}}", { first_name: "<" }, (text) =>
      text.replaceAll("<", "&lt;"),
    ),
  ).toBe("&lt; ");
});
