"use server";

import { getTranslations } from "next-intl/server";
import { ActionError, parseInput, runAction } from "@/lib/actions";
import { getWorkspace } from "@/lib/auth/workspace";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { accessReviewChange } from "./access-review-model";

/** Records a review decision. Roles and access are changed separately on the employee's page. */
export async function changeAccessReview(input: unknown) {
  return runAction(async () => {
    const t = await getTranslations("accessReview");
    const d = parseInput(accessReviewChange, input);
    const ctx = await getWorkspace();
    if (ctx.organization.id !== d.org || !ctx.role.is_superuser || !canWrite(ctx, "team.manage"))
      throw new ActionError(t("unavailable"), "forbidden");
    const { error } = await (
      await createClient()
    ).rpc("workspace_access_review", {
      p_org: d.org,
      p_operation: d.operation,
      p_review: "review" in d ? d.review : null,
      p_membership: "membership" in d ? d.membership : null,
      p_decision: "decision" in d ? d.decision : null,
      p_days: "days" in d ? d.days : null,
    });
    if (error?.code === "40001") throw new ActionError(t("stale"), "conflict");
    if (error?.message.includes("Another administrator")) throw new ActionError(t("ownAccess"), "forbidden");
    if (error) throw new ActionError(t("unavailable"), "forbidden");
    return undefined;
  });
}
