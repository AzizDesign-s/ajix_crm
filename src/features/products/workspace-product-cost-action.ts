"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getWorkspace } from "@/lib/auth/workspace";
import { mayUpdateProductCost } from "./workspace-product-cost-permissions";
import { createClient } from "@/lib/supabase/server";
import { productCostAmount, productCostCurrency, type ProductCostStatus } from "./workspace-product-cost-model";

export async function saveWorkspaceProductCost(
  id: string,
  currency: string,
  revision: string | null,
  _prior: ProductCostStatus,
  form: FormData,
): Promise<ProductCostStatus> {
  const amount = productCostAmount.safeParse(form.get("unitCost"));
  const expectedCurrency = productCostCurrency.safeParse(currency);
  if (
    !amount.success ||
    !expectedCurrency.success ||
    !z.uuid().safeParse(id).success ||
    !z.uuid().nullable().safeParse(revision).success
  )
    return "invalid";
  const digits = ["KWD", "BHD", "OMR"].includes(expectedCurrency.data) ? 3 : 2;
  if ((amount.data.split(".")[1]?.length ?? 0) > digits) return "invalid";
  const ctx = await getWorkspace();
  if (!mayUpdateProductCost(ctx)) return "failed";
  const client = await createClient();
  const { data, error } = await client.rpc("update_workspace_product_cost", {
    p_org: ctx.organization.id,
    p_product: id,
    p_currency: expectedCurrency.data,
    p_revision: revision,
    p_cost: amount.data,
  });
  if (error?.code === "40001") return "conflict";
  if (error) return "failed";
  if (data === "saved") revalidatePath("/[locale]/app/products/" + id, "page");
  return data === "saved" || data === "unchanged" || data === "conflict" || data === "invalid" ? data : "failed";
}
