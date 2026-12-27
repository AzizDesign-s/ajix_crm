import { describe, expect, it } from "vitest";
import {
  needsSafeDirectory,
  safeDirectoryPage,
  visibleDirectoryFields,
  projectionResponse,
} from "@/features/crm/workspace-safe-directory-model";

describe("limited CRM directory", () => {
  it("fails over for hidden fields without changing unrestricted or superuser views", () => {
    const fieldPermissions = [{ entity: "contact", field: "phone", access: "hidden" as const }];
    expect(
      needsSafeDirectory({
        role: { is_superuser: false } as Parameters<typeof needsSafeDirectory>[0]["role"],
        fieldPermissions,
      }),
    ).toBe(true);
    expect(
      needsSafeDirectory({
        role: { is_superuser: true } as Parameters<typeof needsSafeDirectory>[0]["role"],
        fieldPermissions,
      }),
    ).toBe(false);
    expect(
      needsSafeDirectory({
        role: { is_superuser: false } as Parameters<typeof needsSafeDirectory>[0]["role"],
        fieldPermissions: [],
      }),
    ).toBe(false);
  });
  it("displays only scalar allowlisted values present in the projected response", () => {
    expect(
      visibleDirectoryFields("contacts", {
        full_name: "Fixture",
        id: "internal",
        email_normalized: "sensitive",
        phone: null,
        do_not_contact: false,
        email: { unexpected: true },
      }),
    ).toEqual([
      { key: "full_name", value: "Fixture" },
      { key: "do_not_contact", value: false },
    ]);
    expect(projectionResponse.safeParse({ rows: [{ id: "not-a-uuid" }], hasMore: true }).success).toBe(false);
  });
  it("bounds page numbers without interpreting malformed input", () => {
    expect([undefined, "1", "4", "999", "9999", ["2"], "0", "-1"].map(safeDirectoryPage)).toEqual([
      1, 1, 4, 801, 1, 1, 1, 1,
    ]);
  });
});
