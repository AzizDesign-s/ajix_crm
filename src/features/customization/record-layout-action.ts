"use server";

import { getLocale, getTranslations } from "next-intl/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { needsSafeDirectory } from "@/features/crm/workspace-safe-directory-model";
import { ActionError, parseInput, runAction, unwrap } from "@/lib/actions";
import { getWorkspace } from "@/lib/auth/workspace";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { standardLayoutFields } from "./record-layout-fields";
import { layoutEntities, layoutProblem, recordLayoutSchema } from "./record-layout-model";

const target = z.strictObject({ entity: z.enum(layoutEntities), role: z.uuid().nullable() });

async function manager() {
  const [ctx, t] = await Promise.all([getWorkspace(), getTranslations("recordLayouts")]);
  // Someone who cannot see every field would remove the hidden ones from the layout without knowing.
  if (!canWrite(ctx, "customization.manage") || needsSafeDirectory(ctx))
    throw new ActionError(t("refused"), "forbidden");
  return { ctx, t };
}

export async function saveRecordLayout(input: unknown) {
  return runAction(async () => {
    const { ctx, t } = await manager();
    const { entity, role, layout } = parseInput(target.extend({ layout: z.unknown() }), input);
    const parsed = recordLayoutSchema.safeParse(layout);
    if (!parsed.success) throw new ActionError(t("invalid"), "validation");
    const problem = layoutProblem(parsed.data, await standardLayoutFields(ctx, entity, await getLocale()));
    if (problem) throw new ActionError(t(`problem.${problem}`), "validation");
    unwrap(
      await (
        await createClient()
      ).rpc("workspace_record_layout", {
        p_org: ctx.organization.id,
        p_entity: entity,
        p_operation: "save",
        p_role: role,
        p_layout: parsed.data,
      }),
      "recordLayout",
    );
    revalidatePath("/[locale]/app", "layout");
  });
}

export async function clearRecordLayout(input: unknown) {
  return runAction(async () => {
    const { ctx } = await manager();
    const { entity, role } = parseInput(target, input);
    const { error } = await (
      await createClient()
    ).rpc("workspace_record_layout", {
      p_org: ctx.organization.id,
      p_entity: entity,
      p_operation: "clear",
      p_role: role,
    });
    if (error) unwrap({ data: null, error }, "recordLayout");
    revalidatePath("/[locale]/app", "layout");
  });
}
