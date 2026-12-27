"use server";
import { revalidatePath } from "next/cache";
import { getWorkspace } from "@/lib/auth/workspace";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { z } from "zod";

export async function changeWorkspaceDepartment(id: string | null, _previous: string, form: FormData) {
  const ctx = await getWorkspace();
  if (!canWrite(ctx, "team.manage")) return "failed";
  const value = z
    .object({
      mode: z.enum(["save", "archive", "reactivate"]),
      name: z.string().trim().max(80).optional(),
      description: z.string().trim().max(300).optional(),
      head: z.union([z.uuid(), z.literal("")]).optional(),
      confirm: z.literal("yes").optional(),
    })
    .safeParse(Object.fromEntries(form));
  if (!value.success || !z.uuid().nullable().safeParse(id).success) return "failed";
  const v = value.data;
  const { error } = await (
    await createClient()
  ).rpc("change_workspace_department", {
    p_org: ctx.organization.id,
    p_department: id,
    p_action: v.mode,
    p_name: v.name ?? null,
    p_description: v.description ?? null,
    p_head: v.head || null,
    p_confirm: v.confirm === "yes",
  });
  if (error) return "failed";
  revalidatePath("/[locale]/app/team", "page");
  return "saved";
}
