import { expect, test } from "vitest";
import { withDocumentLocale } from "@/i18n/document-locale";

test("switching locale preserves the route, search state, hash, and origin", () => {
  const source = new URL("https://example.test/en/admin/analytics?months=6#totals");
  expect(withDocumentLocale(source, "ar").href).toBe("https://example.test/ar/admin/analytics?months=6#totals");
  expect(source.pathname).toBe("/en/admin/analytics");
  expect(withDocumentLocale(new URL("https://example.test/ar"), "en").pathname).toBe("/en");
  expect(withDocumentLocale(new URL("https://example.test/art"), "ar").pathname).toBe("/ar/art");
});
