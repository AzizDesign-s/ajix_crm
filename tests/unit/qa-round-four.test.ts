import { describe, expect, it } from "vitest";
import { arrangePanels } from "@/features/dashboard/arrange-panels";
import { automationProblem } from "@/features/automation/automation-readiness";
import { workspaceReportRange } from "@/features/reports/workspace-report-range-model";
import { parseCreatedDateRange } from "@/lib/created-date-range";
import { firstName } from "@/lib/first-name";
import { normalizePhone, phoneSearchDigits } from "@/lib/phone";
import { zonedDate, zonedDayStart } from "@/lib/zoned-day";

describe("phone numbers", () => {
  it("finds the same number however it is typed", () => {
    for (const typed of ["050 123 4567", "+971 50 123 4567", "00971501234567", "971-50-123-4567", "501234567"])
      expect(phoneSearchDigits(typed)).toBe("501234567");
    expect(phoneSearchDigits("Villa 12")).toBeNull();
    expect(phoneSearchDigits("1234")).toBeNull();
  });
  it("stores one form and leaves foreign numbers alone", () => {
    expect(normalizePhone("050 123 4567")).toBe("+971501234567");
    expect(normalizePhone("00971 50 123 4567")).toBe("+971501234567");
    expect(normalizePhone("+44 20 7946 0958")).toBe("+44 20 7946 0958");
  });
});

it("greets people by name, not by title", () => {
  expect(firstName("Dr. Layla Haddad")).toBe("Layla");
  expect(firstName("Eng. Omar")).toBe("Omar");
  expect(firstName("د. ليلى حداد")).toBe("ليلى");
  expect(firstName("Drew Smith")).toBe("Drew");
  expect(firstName("Dr.")).toBe("Dr.");
  expect(firstName("")).toBe("");
});

describe("days in the organization's time zone", () => {
  it("starts a day at local midnight, also when clocks change", () => {
    expect(new Date(zonedDayStart("2026-12-30", "Asia/Dubai")).toISOString()).toBe("2026-12-29T20:00:00.000Z");
    expect(new Date(zonedDayStart("2026-03-29", "Europe/London")).toISOString()).toBe("2026-03-29T00:00:00.000Z");
    expect(new Date(zonedDayStart("2026-03-29", "Europe/London", 1)).toISOString()).toBe("2026-03-29T23:00:00.000Z");
    expect(zonedDate("2026-12-29T21:00:00Z", "Asia/Dubai")).toBe("2026-12-30");
  });
  it("uses those days in reports and in the leads list", () => {
    const day = { range: "custom", from: "2026-12-10", to: "2026-12-10" };
    expect(workspaceReportRange(day, "won_lost", new Date(), "Asia/Dubai")).toMatchObject({
      from: "2026-12-09T20:00:00.000Z",
      to: "2026-12-10T19:59:59.999999Z",
      startDate: "2026-12-10",
      endDate: "2026-12-10",
      days: 1,
    });
    expect(
      parseCreatedDateRange(
        new URLSearchParams("createdFrom=2026-12-10&createdThrough=2026-12-10"),
        true,
        "Asia/Dubai",
      ),
    ).toMatchObject({ ok: true, range: { start: "2026-12-09T20:00:00.000Z", end: "2026-12-10T20:00:00.000Z" } });
  });
});

it("names the first thing that keeps a rule from being switched on", () => {
  const ready = { trigger_event: "lead.created", conditions: [], actions: [{ type: "create_task", due_in_hours: 4 }] };
  const check = (change: object) => automationProblem({ ...ready, ...change } as never);
  expect(check({})).toBeNull();
  expect(check({ trigger_event: "deal.won" })).toBe("trigger");
  expect(check({ trigger_event: "task.overdue" })).toBe("overdue");
  expect(check({ actions: [{ type: "send_email" }] })).toBe("action");
  expect(check({ actions: [{ type: "create_task", due_in_hours: 0 }] })).toBe("hours");
});

describe("dashboard panels", () => {
  const plan = (ids: string[], wide: string[] = []) =>
    arrangePanels(
      ids,
      (id) => id.startsWith("m"),
      (id) => wide.includes(id),
    ).map((block) => block.ids.join("+") + (block.full ? "*" : ""));
  it("joins number cards and never leaves a hole beside a panel", () => {
    expect(plan(["m1", "m2", "a", "b", "c"])).toEqual(["m1+m2*", "a", "b", "c*"]);
    expect(plan(["a", "m1", "b", "c", "d"], ["c"])).toEqual(["a*", "m1*", "b*", "c*", "d*"]);
  });
});
