import { z } from "zod";
import type { FieldAccess, WorkspaceContext } from "@/lib/permissions";
const fields = {
  Primary: ["address", "city", "country"],
  Billing: ["billing_address", "billing_city", "billing_country"],
  Shipping: ["shipping_address", "shipping_city", "shipping_country"],
} as const;
export type CompanyAddressKind = keyof typeof fields;
export const companyAddressKinds = Object.keys(fields) as CompanyAddressKind[];
const aliases = ["addresses", ...Object.values(fields).flat()];
export function companyAddressSubmitted(input: Record<string, unknown>) {
  return Object.values(fields)
    .flat()
    .some((field) => Object.hasOwn(input, field));
}
export function companyAddressAccess(ctx: Pick<WorkspaceContext, "role" | "fieldPermissions">): FieldAccess {
  if (ctx.role.is_superuser) return "edit";
  const rules = ctx.fieldPermissions.filter((r) => r.entity === "company" && aliases.includes(r.field));
  return rules.some((r) => r.access === "hidden") ? "hidden" : rules.some((r) => r.access === "read") ? "read" : "edit";
}
const stored = z
  .array(
    z
      .object({
        label: z.string().max(200).optional().nullable(),
        line1: z.string().max(1000).optional().nullable(),
        city: z.string().max(200).optional().nullable(),
        country: z.string().max(200).optional().nullable(),
      })
      .passthrough(),
  )
  .max(50);
type Address = z.infer<typeof stored>[number];
function kindOf(row: Address): CompanyAddressKind | undefined {
  return companyAddressKinds.find((kind) => kind.toLowerCase() === row.label?.trim().toLowerCase());
}
function addressIndex(rows: Address[], kind: CompanyAddressKind) {
  const matches = rows.flatMap((row, index) => (kindOf(row) === kind ? [index] : []));
  if (matches.length > 1) return -2;
  if (matches.length === 1) return matches[0]!;
  // Existing forms treated the first untyped legacy address as primary.
  return kind === "Primary" && rows[0] && !kindOf(rows[0]) ? 0 : -1;
}
export function companyAddressDefaults(raw: unknown) {
  const parsed = stored.safeParse(raw);
  if (!parsed.success) return null;
  const result: Record<string, string> = {};
  for (const kind of companyAddressKinds) {
    const index = addressIndex(parsed.data, kind);
    if (index === -2) return null;
    const row = parsed.data[index];
    const [line, city, country] = fields[kind];
    result[line] = row?.line1 ?? "";
    result[city] = row?.city ?? "";
    result[country] = row?.country ?? "";
  }
  return result;
}
export function companyAddressDisplay(raw: unknown) {
  const parsed = stored.safeParse(raw);
  if (!parsed.success) return null;
  return parsed.data.flatMap((row, i) => {
    const value = [row.line1, row.city, row.country].filter(Boolean).join(", ");
    return value ? [{ key: i, kind: kindOf(row), label: row.label ?? "", value }] : [];
  });
}
export function mergeCompanyAddresses(
  raw: unknown,
  values: Record<string, unknown>,
  submitted: Record<string, unknown>,
) {
  const parsed = stored.safeParse(raw);
  if (!parsed.success) return null;
  const rows = [...parsed.data];
  for (const kind of companyAddressKinds) {
    const keys = fields[kind];
    if (!keys.some((key) => Object.hasOwn(submitted, key))) continue;
    const index = addressIndex(rows, kind);
    if (index === -2) return null;
    const old = rows[index];
    const next: Address = { ...old, label: old?.label ?? kind };
    const props = ["line1", "city", "country"] as const;
    keys.forEach((key, i) => {
      if (Object.hasOwn(submitted, key)) {
        const val = values[key];
        next[props[i]!] = typeof val === "string" && val.trim() ? val.trim() : null;
      }
    });
    if (
      !next.line1 &&
      !next.city &&
      !next.country &&
      Object.keys(next).every((k) => ["label", "line1", "city", "country"].includes(k))
    ) {
      if (index >= 0) rows.splice(index, 1);
    } else if (index >= 0) rows[index] = next;
    else if (kind === "Primary") rows.unshift(next);
    else rows.push(next);
  }
  return rows.length <= 50 ? rows : null;
}
