import { describe, expect, it } from "vitest";
import { isSameOrigin } from "@/lib/security/same-origin";

const request = (headers: Record<string, string>) =>
  ({ url: "http://localhost:3000/api/x", headers: new Headers(headers) }) as unknown as Request;

describe("same-origin check for browser uploads", () => {
  it("accepts the address people actually open", () => {
    expect(isSameOrigin(request({ origin: "http://localhost:3000" }))).toBe(true);
    expect(isSameOrigin(request({ origin: "http://127.0.0.1:3000", host: "127.0.0.1:3000" }))).toBe(true);
    expect(isSameOrigin(request({ origin: "https://crm.example.test" }), "https://crm.example.test/")).toBe(true);
  });
  it("refuses other sites, missing and malformed origins", () => {
    const host = "crm.example.test";
    for (const origin of [
      "https://evil.example",
      "https://crm.example.test.evil.example",
      "https://crm.example.test:444",
      "null",
      "https://crm.example.test/path",
      "ftp://crm.example.test",
    ])
      expect(isSameOrigin(request({ origin, host }), "https://crm.example.test")).toBe(false);
    expect(isSameOrigin(request({ host }), "https://crm.example.test")).toBe(false);
  });
});
