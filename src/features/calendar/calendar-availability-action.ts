"use server";

import { z } from "zod";
import { resolveWorkspace } from "@/lib/auth/workspace";
import { createClient } from "@/lib/supabase/server";
import { validCalendarDay } from "./calendar-time";

export async function workspaceAvailabilityPeople(org: string) {
  const access = await resolveWorkspace();
  if (!access.ok || access.ctx.organization.id !== org) return null;
  const { data, error } = await (await createClient()).rpc("workspace_calendar_availability", { p_org: org });
  const result = z.object({ status: z.literal("people"), owners: z.array(z.uuid()).max(100) }).safeParse(data);
  return !error && result.success ? result.data.owners : null;
}

export async function checkCalendarAvailability(org: string, _state: unknown, form: FormData) {
  const access = await resolveWorkspace();
  if (!access.ok || access.ctx.organization.id !== org) return { status: "unavailable" } as const;
  const date = String(form.get("day") ?? "");
  const owner = String(form.get("owner") ?? "");
  if (!validCalendarDay(date) || !z.uuid().safeParse(owner).success) return { status: "invalid" } as const;
  const { data, error } = await (
    await createClient()
  ).rpc("workspace_calendar_availability", {
    p_org: org,
    p_day: date,
    p_owner: owner,
  });
  const result = z
    .discriminatedUnion("status", [
      z.object({
        status: z.literal("available"),
        slots: z
          .array(
            z.object({
              from: z.string(),
              to: z.string(),
              busy: z.boolean(),
            }),
          )
          .max(50),
      }),
      z.object({ status: z.enum(["missingHours", "invalid", "nonworking"]) }),
    ])
    .safeParse(data);
  return !error && result.success ? { ...result.data, date, owner } : ({ status: "unavailable" } as const);
}
