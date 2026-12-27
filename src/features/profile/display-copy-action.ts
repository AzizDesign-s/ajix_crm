"use server";

import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { ActionError, parseInput, runAction } from "@/lib/actions";
import { getWorkspace } from "@/lib/auth/workspace";
import { displayCopyLimit, formatChoice, isCopiedChoice } from "@/lib/display-copy";
import { createClient } from "@/lib/supabase/server";

const choices = z
  .record(z.string().max(400), z.string().max(displayCopyLimit.value))
  .refine(
    (value) =>
      Object.keys(value).length <= displayCopyLimit.keys && JSON.stringify(value).length <= displayCopyLimit.total,
  );

/** Saves the choices, or removes the copy when none are given. */
export async function saveDisplayCopy(input: unknown) {
  return runAction(async () => {
    const d = parseInput(z.strictObject({ org: z.uuid(), choices }), input);
    const t = await getTranslations("displayCopy");
    const ctx = await getWorkspace();
    const known = Object.keys(d.choices).every(
      (key) => key === formatChoice || isCopiedChoice(key, ctx.organization.id, ctx.userId),
    );
    if (ctx.organization.id !== d.org || !known) throw new ActionError(t("error"), "forbidden");
    const { error } = await (
      await createClient()
    ).rpc("workspace_display_copy", { p_org: d.org, p_choices: d.choices });
    if (error) throw new ActionError(t("error"), "forbidden");
    return undefined;
  });
}
