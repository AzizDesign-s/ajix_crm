import { describe, expect, it } from "vitest";
import {
  parseSecondaryMethods,
  secondaryMethodText,
  secondaryMethodAccess,
} from "@/features/contacts/secondary-methods";
import type { WorkspaceContext } from "@/lib/permissions";

describe("additional contact methods", () => {
  it("normalizes unique values, refuses invalid entries or a list over the maximum, and supports deliberate clearing", () => {
    expect(parseSecondaryMethods("One@example.com; ONE@EXAMPLE.COM\n two@example.com", "email")).toEqual({
      values: ["one@example.com", "two@example.com"],
    });
    expect(parseSecondaryMethods("test@example.com, invalid", "email")).toEqual({ error: "invalid" });
    expect(parseSecondaryMethods("+971 (50) 000-0000; +971500000000", "phone")).toEqual({ values: ["+971500000000"] });
    expect(parseSecondaryMethods("123456", "phone")).toEqual({ error: "invalid" });
    expect(
      parseSecondaryMethods(Array.from({ length: 11 }, (_, i) => "qa" + i + "@example.com").join(","), "email"),
    ).toEqual({ error: "maximum" });
    expect(parseSecondaryMethods("", "email")).toEqual({ values: [] });
  });
  it("supports known legacy values and denies derived secondary aliases conservatively", () => {
    expect(secondaryMethodText(["a@example.com", { value: "b@example.com" }, { label: "hidden" }])).toBe(
      "a@example.com, b@example.com",
    );
    const ctx: Pick<WorkspaceContext, "role" | "fieldPermissions"> = {
      role: { id: "r", key: "staff", name: "Staff", rank: 4, is_superuser: false },
      fieldPermissions: [
        { entity: "contact", field: "email", access: "read" },
        { entity: "contact", field: "email_normalized", access: "hidden" },
        { entity: "contact", field: "whatsapp", access: "read" },
      ],
    };
    expect(secondaryMethodAccess(ctx, "email")).toBe("hidden");
    expect(secondaryMethodAccess(ctx, "phone")).toBe("read");
  });
});
