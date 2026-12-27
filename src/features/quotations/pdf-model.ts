import { z } from "zod";
import { formatDate } from "@/lib/utils";
import { fieldAccess, type WorkspaceContext } from "@/lib/permissions";

const quotationPricingFields = [
  "pricing",
  "total",
  "subtotal",
  "discount_total",
  "tax_total",
  "grand_total",
  "unit_price",
  "discount_percent",
  "max_discount_percent",
  "quantity",
  "currency",
  "line_total",
  "tax_rate",
  "line_subtotal",
  "line_discount",
  "line_tax",
] as const;
type FieldContext = Pick<WorkspaceContext, "fieldPermissions" | "role">;
function quotationPricingRules(ctx: FieldContext) {
  return [
    fieldAccess(ctx, "deal", "value"),
    ...["unit_price", "max_discount_percent"].map((field) => fieldAccess(ctx, "product", field)),
    ...quotationPricingFields.map((field) => fieldAccess(ctx, "quotation", field)),
  ];
}
export function quotationPricingVisible(ctx: FieldContext) {
  return quotationPricingRules(ctx).every((rule) => rule !== "hidden");
}
export function quotationContentVisible(ctx: FieldContext) {
  return quotationPricingVisible(ctx) && fieldAccess(ctx, "quotation", "title") !== "hidden";
}
export function quotationTitleEditable(ctx: FieldContext) {
  return fieldAccess(ctx, "quotation", "title") === "edit";
}
export function quotationPricingEditable(ctx: FieldContext) {
  return (
    quotationPricingVisible(ctx) &&
    quotationPricingFields.every((field) => fieldAccess(ctx, "quotation", field) === "edit")
  );
}
export function quotationLogoPath(org: string, value: unknown) {
  if (!z.uuid().safeParse(org).success || typeof value !== "string" || !value.startsWith(org + "/")) return null;
  return /^logo-\d+\.(png|jpg|webp)$/.test(value.slice(org.length + 1)) ? value : null;
}
export function quotationPdfVersion(expected: string | null, values: string[]) {
  if (!values.length) return expected;
  return values.length === 1 && z.uuid().safeParse(values[0]).success ? values[0]! : null;
}
/** Numeric civil dates remain unambiguous in the Arabic PDF renderer's bidi layout. */
export function quotationPdfDate(value: string | null | undefined, locale: "en" | "ar") {
  if (locale === "ar") return z.iso.date().safeParse(value).success ? value! : "-";
  return formatDate(value, locale);
}
export function quotationPdfHref(quotationId: string, versionId: string, locale: "en" | "ar", inline = false) {
  if (!z.uuid().safeParse(quotationId).success || !z.uuid().safeParse(versionId).success)
    throw new Error("Invalid quotation or version");
  const query = new URLSearchParams({ version: versionId, locale });
  if (inline) query.set("inline", "1");
  return `/api/quotations/${quotationId}/pdf?${query}`;
}

export function quotationPdfFilename(number: string, version: number) {
  return (number.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 100) || "quotation") + `-v${version}.pdf`;
}
