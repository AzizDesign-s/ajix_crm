import { z } from "zod";
import { can, canWrite, fieldAccess, type WorkspaceContext } from "@/lib/permissions";
import { calendarWallTime } from "./calendar-time";

const requiredFields = ["id", "type", "status", "start_at", "end_at", "updated_at", "all_day"];
export function canReadMeetingSchedule(ctx: WorkspaceContext) {
  return (
    can(ctx, "calendar.read") &&
    can(ctx, "activities.read") &&
    requiredFields.every((field) => fieldAccess(ctx, "activity", field) !== "hidden")
  );
}
export function canWriteMeetingSchedule(ctx: WorkspaceContext) {
  return (
    canReadMeetingSchedule(ctx) &&
    canWrite(ctx, "activities.update") &&
    ["status", "start_at", "end_at"].every((field) => fieldAccess(ctx, "activity", field) === "edit")
  );
}
const iso = z.iso.datetime({ offset: true });
export const meetingScheduleResult = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("loaded"),
    editable: z.boolean(),
    start_at: iso.nullable(),
    end_at: iso.nullable(),
    updated_at: iso,
  }),
  z.object({ status: z.enum(["saved", "invalid", "stale", "unavailable"]) }),
]);
export type MeetingScheduleResult = z.infer<typeof meetingScheduleResult>;
export function meetingWallInput(value: string | null, zone: string) {
  if (!value) return "";
  try {
    return new Intl.DateTimeFormat("sv-SE", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    })
      .format(new Date(value))
      .replace(" ", "T");
  } catch {
    return "";
  }
}
export function resolveMeetingSchedule(start: string, end: string, zone: string) {
  try {
    const from = calendarWallTime(start, zone),
      to = calendarWallTime(end, zone);
    return from && to && Date.parse(to) > Date.parse(from) ? { start: from, end: to } : null;
  } catch {
    return null;
  }
}
