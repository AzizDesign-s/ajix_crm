import { expect, it } from "vitest";
import { holidayInput, holidayRows } from "@/features/settings/workspace-holidays-model";
it("keeps valid date-only holidays and rejects invalid dates and additional fields", () => {
  expect(holidayInput.parse({ operation: "add", date: "2028-02-29", name: " Holiday " })).toMatchObject({
    date: "2028-02-29",
    name: "Holiday",
  });
  for (const date of ["2027-02-29", "2026-01-01T00:00:00Z", "2200-01-01", "2026-13-01"])
    expect(holidayInput.safeParse({ operation: "add", date, name: "Holiday" }).success).toBe(false);
  expect(
    holidayInput.safeParse({ operation: "add", date: "2026-12-26", name: "Holiday", organization_id: "other" }).success,
  ).toBe(false);
  expect(
    holidayRows.safeParse(
      Array(501).fill({
        id: "da736039-85d6-4e55-b1b9-c0380460afc5",
        holiday_date: "2026-12-26",
        name: "Holiday",
        updated_at: "2026-12-26T00:00:00Z",
      }),
    ).success,
  ).toBe(false);
});
