import { describe, expect, it } from "vitest";
import {
  parseResponseTarget,
  responseQueueBoundary,
  responseQueueFilter,
  supportResponseTargetState,
} from "@/features/support/response-policy";

describe("support first response target", () => {
  const due = "2026-12-19T12:00:00Z";
  const time = Date.parse(due);
  it("is disabled on blank and accepts only valid whole calendar minutes", () => {
    expect(parseResponseTarget(" ")).toBeNull();
    expect(parseResponseTarget("43200")).toBe(43200);
    for (const invalid of ["0", "-1", "43201", "1.5", "1e2", "abc"]) {
      expect(parseResponseTarget(invalid)).toBeUndefined();
    }
  });
  it("is pending until the exact deadline, and distinguishes absent policy", () => {
    expect(supportResponseTargetState(null, null, time)).toBe("untracked");
    expect(supportResponseTargetState(due, null, time)).toBe("pending");
    expect(supportResponseTargetState(due, null, time + 1)).toBe("breached");
  });
  it("uses reply time, and never represents a closed ticket as waiting", () => {
    expect(supportResponseTargetState(due, due, time + 1)).toBe("onTime");
    expect(supportResponseTargetState(due, "2026-12-19T12:00:01Z", time + 1000)).toBe("breached");
    expect(supportResponseTargetState(due, null, time, true)).toBe("closedWithoutReply");
  });
});

it("only accepts declared queue filters and uses the exact UTC snapshot boundary", () => {
  expect(responseQueueFilter("due")).toBe("due");
  expect(responseQueueFilter("overdue")).toBe("overdue");
  expect(responseQueueFilter("answered")).toBe("answered");
  expect(responseQueueFilter("overdue,answered")).toBeUndefined();
  expect(responseQueueBoundary(Date.parse("2026-12-19T12:00:00+04:00"))).toBe("2026-12-19T08:00:00.000Z");
});
