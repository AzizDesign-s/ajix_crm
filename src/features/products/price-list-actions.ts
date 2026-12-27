"use server";
import { revalidatePath } from "next/cache";
import { resolveWorkspace } from "@/lib/auth/workspace";
import { createClient } from "@/lib/supabase/server";
import { priceListAccess, priceListInput } from "./price-list-model";

export async function savePriceList(data: FormData) {
  try {
    const workspace = await resolveWorkspace();
    if (!workspace.ok || !priceListAccess(workspace.ctx).edit) return false;
    const reply = await (
      await createClient()
    ).rpc("workspace_price_list_edit", { p_org: workspace.ctx.organization.id, ...priceListInput(data) });
    if (reply.error) return false;
    revalidatePath("/[locale]/app/products/price-lists", "page");
    return true;
  } catch {
    return false;
  }
}
