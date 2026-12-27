"use server";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth/workspace";
import { createClient } from "@/lib/supabase/server";
import {
  mayCreateProductCategory,
  productCategoryName,
  categoryLifecycleInput,
  categoryLifecycleResult,
} from "./category-model";

export async function createProductCategory(input: unknown) {
  const name = productCategoryName.safeParse(input);
  if (!name.success) return "invalid" as const;
  const ctx = await requirePermission("products.update", { write: true });
  if (!mayCreateProductCategory(ctx)) return "failed" as const;
  const db = await createClient();
  const { error } = await db
    .from("product_categories")
    .insert({ organization_id: ctx.organization.id, name: name.data });
  if (error) return error.code === "23505" ? ("duplicate" as const) : ("failed" as const);
  revalidatePath("/[locale]/app/products", "page");
  revalidatePath("/[locale]/app/products/new", "page");
  revalidatePath("/[locale]/app/products/[id]", "page");
  return "saved" as const;
}

export async function manageProductCategory(input: unknown) {
  const request = categoryLifecycleInput.safeParse(input);
  if (!request.success) return { status: "invalid" } as const;
  const ctx = await requirePermission("products.update", { write: true });
  if (!mayCreateProductCategory(ctx)) return { status: "unavailable" } as const;
  const v = request.data;
  const db = await createClient();
  const r = await db.rpc("workspace_product_category_lifecycle", {
    p_org: ctx.organization.id,
    p_id: v.id,
    p_operation: v.operation,
    p_expected: v.expected,
    ...(v.operation === "rename" ? { p_name: v.name } : {}),
  });
  const parsed = categoryLifecycleResult.safeParse(r.error ? null : r.data);
  if (!parsed.success) return { status: "unavailable" } as const;
  if (parsed.data.status === "saved") {
    revalidatePath("/[locale]/app/products", "page");
    revalidatePath("/[locale]/app/products/new", "page");
    revalidatePath("/[locale]/app/products/[id]", "page");
  }
  return parsed.data;
}
