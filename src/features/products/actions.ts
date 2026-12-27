"use server";

import { z } from "zod";
import { saveOwnedRecord } from "@/features/records/crud";
import { ActionError, parseInput, runAction, unwrap } from "@/lib/actions";
import { getWorkspace } from "@/lib/auth/workspace";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { productSchema } from "@/lib/validation/schemas";

export async function saveProduct(input: Record<string, unknown>, id?: string, expectedUpdatedAt?: string) {
  return runAction(
    () =>
      saveOwnedRecord({
        table: "products",
        entity: "product",
        prefix: "products",
        schema: productSchema,
        input,
        id,
        expectedUpdatedAt,
        transform: (d) => ({ ...d, tax_rate: d.tax_category === "standard" ? d.tax_rate : 0 }),
      }),
    "Item saved",
  );
}

const bulkSchema = z.object({
  action: z.enum(["activate", "deactivate", "delete"]),
  ids: z.array(z.string().uuid()).min(1).max(500),
});

export async function bulkProductAction(action: string, ids: string[]) {
  return runAction(async () => {
    const ctx = await getWorkspace();
    const input = parseInput(bulkSchema, { action, ids });
    if (!canWrite(ctx, input.action === "delete" ? "products.delete" : "products.update"))
      throw new ActionError("You do not have permission to perform this action.", "forbidden");
    const supabase = await createClient();
    const patch =
      input.action === "delete"
        ? { deleted_at: new Date().toISOString(), status: "inactive" }
        : { status: input.action === "activate" ? "active" : "inactive" };
    const updated = unwrap(
      await supabase
        .from("products")
        .update(patch)
        .in("id", input.ids)
        .eq("organization_id", ctx.organization.id)
        .select("id"),
      "bulkProducts",
    ) as { id: string }[];
    return { updated: updated.length, requested: input.ids.length };
  }, "Items updated");
}

export async function createProductCategory(name: string) {
  return runAction(async () => {
    const ctx = await getWorkspace();
    const supabase = await createClient();
    const created = unwrap(
      await supabase
        .from("product_categories")
        .insert({ organization_id: ctx.organization.id, name: z.string().trim().min(1).max(80).parse(name) })
        .select("id")
        .single(),
      "createCategory",
    );
    return { id: created.id as string };
  }, "Category created");
}
