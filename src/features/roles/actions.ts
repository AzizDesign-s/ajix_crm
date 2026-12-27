"use server";

import { z } from "zod";
import { getTranslations } from "next-intl/server";
import { ActionError, parseInput, runAction, unwrap } from "@/lib/actions";
import { getWorkspace } from "@/lib/auth/workspace";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

const roleSchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().max(300).optional().nullable(),
  rank: z.coerce.number().int().min(0).max(99),
  permissions: z
    .array(z.object({ key: z.string().regex(/^[a-z_]+\.[a-z_]+$/), scope: z.enum(["own", "team", "all"]) }))
    .max(200),
  fieldRules: z
    .array(
      z
        .object({
          entity: z.enum(["lead", "contact", "company", "deal", "product", "quotation", "activity", "employee"]),
          field: z.string().regex(/^[a-z_]{1,60}$/),
          access: z.enum(["hidden", "read", "edit"]),
        })
        .refine((rule) => rule.entity !== "activity" || ["outcome", "participants"].includes(rule.field))
        .refine((rule) => rule.entity !== "employee" || ["employee_code", "work_phone"].includes(rule.field)),
    )
    .max(200),
});

export async function saveRoleAction(roleId: string | null, input: unknown) {
  return runAction(async () => {
    const ctx = await getWorkspace();
    if (!canWrite(ctx, "roles.manage"))
      throw new ActionError("You do not have permission to manage roles.", "forbidden");
    const data = parseInput(roleSchema, input);
    const supabase = await createClient();
    const result = await supabase.rpc("save_role_with_fields", {
      p_org: ctx.organization.id,
      p_role_id: roleId,
      p_name: data.name,
      p_description: data.description ?? null,
      p_rank: data.rank,
      p_permissions: data.permissions,
      p_rules: data.fieldRules,
    });
    if (result.error?.code === "PGRST202" || result.error?.code === "42883") {
      const t = await getTranslations("roles");
      throw new ActionError(t("databaseUpgradeRequired"), "workspace_upgrade_required");
    }
    const id = unwrap(result, "saveRole") as string;
    return { id };
  }, "Role saved");
}

export async function deleteRoleAction(roleId: string) {
  return runAction(async () => {
    const supabase = await createClient();
    const { data } = await supabase
      .from("organization_roles")
      .delete()
      .eq("id", z.string().uuid().parse(roleId))
      .select("id");
    if (!data?.length) throw new ActionError("System roles and roles with members cannot be deleted.", "forbidden");
    return undefined;
  }, "Role deleted");
}
