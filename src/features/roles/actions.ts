"use server";

import { z } from "zod";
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
      z.object({
        entity: z.enum(["lead", "contact", "company", "deal", "product", "quotation"]),
        field: z.string().regex(/^[a-z_]{1,60}$/),
        access: z.enum(["hidden", "read", "edit"]),
      }),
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
    const id = unwrap(
      await supabase.rpc("save_role", {
        p_org: ctx.organization.id,
        p_role_id: roleId,
        p_name: data.name,
        p_description: data.description ?? null,
        p_rank: data.rank,
        p_permissions: data.permissions,
      }),
      "saveRole",
    ) as string;
    unwrap(
      await supabase.rpc("save_field_permissions", {
        p_org: ctx.organization.id,
        p_role_id: id,
        p_rules: data.fieldRules,
      }),
      "saveFieldPermissions",
    );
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
