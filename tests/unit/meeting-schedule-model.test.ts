import { expect, it } from "vitest";
import {
  canReadMeetingSchedule,
  canWriteMeetingSchedule,
  meetingWallInput,
  resolveMeetingSchedule,
} from "@/features/calendar/meeting-schedule-model";
import type { WorkspaceContext } from "@/lib/permissions";

const ctx = {
  role: { is_superuser: false },
  permissions: { "calendar.read": "own", "activities.read": "own", "activities.update": "own" },
  modules: ["calendar", "activities"],
  fieldPermissions: [],
  accessLevel: "write",
} as unknown as WorkspaceContext;
it("uses the workspace timezone and rejects ambiguous or inverted wall times", () => {
  expect(meetingWallInput("2026-12-26T07:00:00Z", "Asia/Dubai")).toBe("2026-12-26T11:00:00");
  expect(resolveMeetingSchedule("2026-12-26T11:00", "2026-12-26T12:00", "Asia/Dubai")).toEqual({
    start: "2026-12-26T07:00:00.000Z",
    end: "2026-12-26T08:00:00.000Z",
  });
  expect(resolveMeetingSchedule("2026-12-26T12:00", "2026-12-26T11:00", "Asia/Dubai")).toBeNull();
  expect(resolveMeetingSchedule("2026-11-01T01:30", "2026-11-01T03:00", "America/New_York")).toBeNull();
});
it("requires Calendar and activity authorization and writable scheduling fields", () => {
  expect(canWriteMeetingSchedule(ctx)).toBe(true);
  expect(canReadMeetingSchedule({ ...ctx, permissions: { "activities.read": "own" } })).toBe(false);
  expect(canWriteMeetingSchedule({ ...ctx, accessLevel: "read" })).toBe(false);
  expect(
    canWriteMeetingSchedule({ ...ctx, fieldPermissions: [{ entity: "activity", field: "start_at", access: "read" }] }),
  ).toBe(false);
  expect(
    canReadMeetingSchedule({ ...ctx, fieldPermissions: [{ entity: "activity", field: "end_at", access: "hidden" }] }),
  ).toBe(false);
});
