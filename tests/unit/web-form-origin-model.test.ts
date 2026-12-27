import { expect, it } from "vitest";
import { webFormOrigins } from "@/features/marketing/web-form-origin-model";
it("normalizes explicit valid origins and preserves intentional blank", () => {
  expect(webFormOrigins("https://Example.test/ http://127.0.0.1:3188, https://example.test")).toEqual([
    "https://example.test",
    "http://127.0.0.1:3188",
  ]);
  expect(webFormOrigins("")).toEqual([]);
});
it("rejects malformed origin lists instead of silently creating an unrestricted form", () => {
  for (const invalid of [
    "*",
    "example.test",
    "https://example.test/path",
    "https://user:pass@example.test",
    "https://example.test?x=1",
    "https://example.test/#x",
    "ftp://example.test",
    "https://example.test,invalid",
  ])
    expect(webFormOrigins(invalid)).toBeNull();
  expect(webFormOrigins(Array.from({ length: 21 }, (_, i) => `https://example${i}.test`).join(" "))).toBeNull();
});
