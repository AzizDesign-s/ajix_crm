import { describe, expect, it } from "vitest";
import { recordFormOutcome } from "@/components/forms/record-form-outcome";
describe("confirmed record save", () => {
  it("resets only explicit opted-in create-another; the ordinary submit opens the created record", () => {
    expect(
      recordFormOutcome({ another: true, allowCreateAnother: true, redirectTo: "/app/leads/:id", id: "123" }),
    ).toEqual({ kind: "reset" });
    expect(
      recordFormOutcome({ another: false, allowCreateAnother: true, redirectTo: "/app/leads/:id", id: "123" }),
    ).toEqual({ kind: "navigate", href: "/app/leads/123" });
    expect(
      recordFormOutcome({ another: true, allowCreateAnother: false, redirectTo: "/app/leads/:id", id: "123" }),
    ).toEqual({ kind: "navigate", href: "/app/leads/123" });
  });
  it("never creates an incomplete detail URL when no ID is returned", () => {
    expect(recordFormOutcome({ another: false, allowCreateAnother: false, redirectTo: "/app/leads/:id" })).toEqual({
      kind: "refresh",
    });
    expect(recordFormOutcome({ another: false, allowCreateAnother: false, redirectTo: "/app/leads" })).toEqual({
      kind: "navigate",
      href: "/app/leads",
    });
  });
});
