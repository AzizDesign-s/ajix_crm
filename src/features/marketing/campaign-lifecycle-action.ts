"use server";

import { getTranslations } from "next-intl/server";
import { ActionError, parseInput, runAction } from "@/lib/actions";
import { getWorkspace } from "@/lib/auth/workspace";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { campaignLifecycleChange } from "./campaign-lifecycle-model";

export async function changeCampaignLifecycle(input: unknown) {
  return runAction(async () => {
    const change = parseInput(campaignLifecycleChange, input);
    const t = await getTranslations("campaignLifecycle");
    const ctx = await getWorkspace();
    if (!canWrite(ctx, "marketing.manage")) throw new ActionError(t("denied"), "forbidden");
    const { data, error } = await (
      await createClient()
    ).rpc("workspace_change_campaign", {
      p_org: ctx.organization.id,
      p_campaign: change.campaign,
      p_action: change.action,
      p_owner: change.action === "owner" ? change.owner : null,
    });
    if (error) throw new ActionError(t("failed"), "rule");
    if (data === "in_use")
      throw new ActionError(t(change.action === "delete" ? "deleteInUse" : "archiveInUse"), "rule");
    return undefined;
  });
}
