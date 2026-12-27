"use server";

import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { ActionError, parseInput, runAction } from "@/lib/actions";
import { getWorkspace } from "@/lib/auth/workspace";
import { createClient } from "@/lib/supabase/server";
import { mutedCategories } from "./notification-choices-model";

export async function saveNotificationChoices(input: unknown) {
  return runAction(async () => {
    const d = parseInput(z.strictObject({ org: z.uuid(), muted: mutedCategories }), input);
    const t = await getTranslations("workspaceNotifications");
    const ctx = await getWorkspace();
    if (ctx.organization.id !== d.org) throw new ActionError(t("choicesError"), "forbidden");
    const { error } = await (
      await createClient()
    ).rpc("workspace_notification_choices", { p_org: d.org, p_muted: d.muted });
    if (error) throw new ActionError(t("choicesError"), "forbidden");
    return undefined;
  });
}
