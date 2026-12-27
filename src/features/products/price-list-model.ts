import { z } from "zod";
import { CURRENCIES } from "@/config/site";
import { can, canWrite, fieldAccess, scopeOf, type WorkspaceContext } from "@/lib/permissions";
export function priceListAccess(ctx: WorkspaceContext) {
  const view =
    can(ctx, "products.read") &&
    scopeOf(ctx, "products.read") === "all" &&
    ["unit_price", "max_discount_percent", "name"].every((key) => fieldAccess(ctx, "product", key) !== "hidden");
  return {
    view,
    edit:
      view &&
      canWrite(ctx, "products.update") &&
      scopeOf(ctx, "products.update") === "all" &&
      fieldAccess(ctx, "product", "unit_price") === "edit",
  };
}
export const priceBook = z.object({
  lists: z
    .array(
      z.object({ id: z.uuid(), name: z.string(), currency: z.enum(CURRENCIES), archived_at: z.string().nullable() }),
    )
    .max(30),
  entries: z
    .array(z.object({ product_id: z.uuid(), name: z.string(), price: z.string().regex(/^\d{1,12}\.\d{3}$/) }))
    .max(100),
  products: z.array(z.object({ id: z.uuid(), name: z.string() })).max(100),
});
export function priceListPrecision(currency?: string): 2 | 3 {
  return currency === "KWD" || currency === "BHD" || currency === "OMR" ? 3 : 2;
}
export function currentListPrice(
  entries: readonly { product_id: string; price: string }[],
  productId: string,
  currency?: string,
): string {
  const stored = entries.find((entry) => entry.product_id === productId)?.price;
  if (!stored) return "";
  // Storage uses three fractional digits. Drop only a redundant trailing zero;
  // never round or convert a monetary value to a floating-point number.
  return priceListPrecision(currency) === 2 && stored.endsWith("0") ? stored.slice(0, -1) : stored;
}
export function priceListInput(data: FormData) {
  const kind = z.enum(["create", "rename", "archive", "entry"]).parse(data.get("intent"));
  const name =
    kind === "create" || kind === "rename" ? z.string().trim().min(1).max(100).parse(data.get("name")) : null;
  const amount =
    kind === "entry"
      ? z
          .string()
          .regex(/^\d{1,12}(\.\d{1,3})?$/)
          .parse(data.get("price"))
      : null;
  const confirm = data.get("confirm") === "yes";
  if (kind === "archive" && !confirm) throw new Error("Confirmation required");
  return {
    p_list: kind === "create" ? null : z.uuid().parse(data.get("list")),
    p_intent: kind,
    p_name: name,
    p_currency: kind === "create" ? z.enum(CURRENCIES).parse(data.get("currency")) : null,
    p_product: kind === "entry" ? z.uuid().parse(data.get("product")) : null,
    p_price: amount,
    p_confirm: confirm,
  };
}
