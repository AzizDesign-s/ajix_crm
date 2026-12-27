"use server";

import { z } from "zod";
import { getTranslations } from "next-intl/server";
import { ActionError, parseInput, runAction, unwrap } from "@/lib/actions";
import { getWorkspace } from "@/lib/auth/workspace";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { automationSchema } from "@/lib/validation/schemas";

async function requireAutomation() {
  const ctx = await getWorkspace();
  if (!canWrite(ctx, "automation.manage"))
    throw new ActionError("You do not have permission to manage automations.", "forbidden");
  return ctx;
}

export async function saveAutomation(input: unknown, id?: string) {
  return runAction(async () => {
    const ctx = await requireAutomation();
    const data = parseInput(automationSchema, input);
    const supabase = await createClient();
    if (id) {
      unwrap(
        await supabase
          .from("automation_workflows")
          .update(data)
          .eq("id", z.string().uuid().parse(id))
          .select("id")
          .single(),
        "updateAutomation",
      );
      return { id };
    }
    const row = unwrap(
      await supabase
        .from("automation_workflows")
        .insert({ ...data, organization_id: ctx.organization.id, created_by: ctx.userId })
        .select("id")
        .single(),
      "createAutomation",
    );
    return { id: row.id as string };
  }, "Workflow saved");
}

export async function duplicateAutomation(id: string) {
  return runAction(async () => {
    const ctx = await requireAutomation();
    const t = await getTranslations("automation");
    const supabase = await createClient();
    const source = unwrap(
      await supabase
        .from("automation_workflows")
        .select("name, description, trigger_event, conditions, actions, max_runs_per_hour")
        .eq("id", z.string().uuid().parse(id))
        .eq("organization_id", ctx.organization.id)
        .single(),
      "readAutomation",
    );
    // A copy always starts switched off, so it cannot run twice before it is reviewed.
    const data = parseInput(automationSchema, {
      ...source,
      name: t("copyName", { name: source.name.slice(0, 100) }),
      is_active: false,
    });
    const row = unwrap(
      await supabase
        .from("automation_workflows")
        .insert({ ...data, organization_id: ctx.organization.id, created_by: ctx.userId })
        .select("id")
        .single(),
      "duplicateAutomation",
    );
    return { id: row.id as string };
  });
}

export async function toggleAutomation(id: string, active: boolean) {
  return runAction(async () => {
    await requireAutomation();
    const supabase = await createClient();
    unwrap(
      await supabase
        .from("automation_workflows")
        .update({ is_active: active })
        .eq("id", z.string().uuid().parse(id))
        .select("id")
        .single(),
      "toggleAutomation",
    );
    return undefined;
  });
}

export async function deleteAutomation(id: string) {
  return runAction(async () => {
    await requireAutomation();
    const supabase = await createClient();
    const { data } = await supabase
      .from("automation_workflows")
      .delete()
      .eq("id", z.string().uuid().parse(id))
      .select("id");
    if (!data?.length) throw new ActionError("Workflow could not be deleted.", "forbidden");
    return undefined;
  }, "Workflow deleted");
}
