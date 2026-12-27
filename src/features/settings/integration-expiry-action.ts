"use server";

import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { ActionError, parseInput, runAction } from "@/lib/actions";
import { getWorkspace } from "@/lib/auth/workspace";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

export async function saveIntegrationExpiry(input: unknown) {
  return runAction(async () => {
    const t = await getTranslations("integrationDirectory");
    const d = parseInput(
      z.strictObject({ org: z.uuid(), connection: z.uuid(), expires: z.iso.date().nullable() }),
      input,
    );
    const ctx = await getWorkspace();
    if (ctx.organization.id !== d.org || !canWrite(ctx, "integrations.manage"))
      throw new ActionError(t("failed"), "forbidden");
    const { error } = await (
      await createClient()
    ).rpc("workspace_set_integration_expiry", { p_org: d.org, p_connection: d.connection, p_expires: d.expires });
    if (error) throw new ActionError(t("failed"), "forbidden");
    return undefined;
  });
}
