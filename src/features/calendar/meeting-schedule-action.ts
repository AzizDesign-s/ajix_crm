"use server";
import { z } from "zod";
import { resolveWorkspace } from "@/lib/auth/workspace";
import { createClient } from "@/lib/supabase/server";
import {
  canReadMeetingSchedule,
  canWriteMeetingSchedule,
  meetingScheduleResult,
  resolveMeetingSchedule,
  type MeetingScheduleResult,
} from "./meeting-schedule-model";
import { revalidatePath } from "next/cache";

const inputSchema = z.discriminatedUnion("operation", [
  z.strictObject({ operation: z.literal("read"), meeting: z.uuid() }),
  z.strictObject({
    operation: z.literal("reschedule"),
    meeting: z.uuid(),
    expected: z.iso.datetime({ offset: true }),
    start: z.string().max(32),
    end: z.string().max(32),
  }),
  z.strictObject({ operation: z.literal("cancel"), meeting: z.uuid(), expected: z.iso.datetime({ offset: true }) }),
]);
export async function meetingSchedule(input: unknown): Promise<MeetingScheduleResult> {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return { status: "invalid" };
  const access = await resolveWorkspace();
  if (!access.ok || !canReadMeetingSchedule(access.ctx)) return { status: "unavailable" };
  const v = parsed.data,
    ctx = access.ctx;
  if (v.operation !== "read" && !canWriteMeetingSchedule(ctx)) return { status: "unavailable" };
  const schedule =
    v.operation === "reschedule" ? resolveMeetingSchedule(v.start, v.end, ctx.organization.timezone) : null;
  if (v.operation === "reschedule" && !schedule) return { status: "invalid" };
  const r = await (
    await createClient()
  ).rpc("workspace_meeting_schedule", {
    p_org: ctx.organization.id,
    p_meeting: v.meeting,
    p_operation: v.operation,
    ...(v.operation === "read" ? {} : { p_expected: v.expected }),
    ...(schedule ? { p_start: schedule.start, p_end: schedule.end } : {}),
  });
  const result = meetingScheduleResult.safeParse(r.error ? null : r.data);
  if (!result.success) return { status: "unavailable" };
  if (result.data.status === "saved") {
    revalidatePath("/[locale]/app/calendar", "page");
    revalidatePath("/[locale]/app/activities/[id]", "page");
    revalidatePath("/[locale]/app/activities", "page");
  }
  if (result.data.status === "loaded")
    return { ...result.data, editable: result.data.editable && canWriteMeetingSchedule(ctx) };
  return result.data;
}
