import { expect, test } from "vitest";
import { countMetricDays, metricDayWindow, sparklinePoints } from "@/features/platform/list-kpi-chart";

test("counts exactly seven UTC days, including zero days and excluding both endpoints outside the window", () => {
  const { start, end } = metricDayWindow(new Date("2026-12-21T18:00:00Z"));
  expect(new Date(start).toISOString()).toBe("2026-12-15T00:00:00.000Z");
  expect(new Date(end).toISOString()).toBe("2026-12-22T00:00:00.000Z");
  expect(
    countMetricDays(
      [
        "bad",
        "2026-12-14T23:59:59Z",
        "2026-12-15T00:00:00Z",
        "2026-12-21T02:00:00Z",
        "2026-12-21T18:00:00Z",
        "2026-12-22T00:00:00Z",
      ],
      start,
    ),
  ).toEqual([1, 0, 0, 0, 0, 0, 2]);
  expect(sparklinePoints([0, 0])).toBe("0.00,29.00 160.00,29.00");
});
