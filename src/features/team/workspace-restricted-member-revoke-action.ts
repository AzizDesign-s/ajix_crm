"use server";

import { getLocale } from "next-intl/server";
import { z } from "zod";
import { ActionError, parseInput, runAction } from "@/lib/actions";
import { getWorkspace } from "@/lib/auth/workspace";
import { can, canWrite, scopeOf } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { restrictedRevokeCopy, restrictedRevokeState } from "./workspace-restricted-member-revoke-model";

const schema = z.object({ member: z.uuid(), license: z.enum(["lite", "billing"]), confirmed: z.literal(true) });

export async function revokeWorkspaceRestrictedMember(input: unknown) {
  const t = restrictedRevokeCopy[(await getLocale()) === "ar" ? "ar" : "en"];
  return runAction(async () => {
    const data = parseInput(schema, input);
    const ctx = await getWorkspace();
    if (
      !ctx.role.is_superuser ||
      !can(ctx, "team.read") ||
      !canWrite(ctx, "team.manage") ||
      scopeOf(ctx, "team.manage") !== "all"
    )
      throw new ActionError(t.unavailable, "forbidden");
    const result = await (
      await createClient()
    ).rpc("workspace_revoke_restricted_member", {
      p_org: ctx.organization.id,
      p_member: data.member,
      p_expected_license: data.license,
      p_confirm: data.confirmed,
    });
    const state = restrictedRevokeState(result.error ? null : result.data);
    if (state !== "revoked") throw new ActionError(t[state], state);
    return state;
  }, t.revoked);
}
