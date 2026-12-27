import { z } from "zod";
import type { WorkspaceContext } from "@/lib/permissions";

export const directoryFields = {
  leads: [
    "full_name",
    "first_name",
    "last_name",
    "company_name",
    "job_title",
    "email",
    "phone",
    "whatsapp",
    "website",
    "priority",
    "estimated_value",
    "score",
    "currency",
    "next_follow_up_at",
    "description",
  ],
  contacts: [
    "full_name",
    "first_name",
    "last_name",
    "job_title",
    "department",
    "email",
    "phone",
    "whatsapp",
    "preferred_channel",
    "do_not_contact",
  ],
  companies: [
    "name",
    "legal_name",
    "industry",
    "website",
    "email",
    "phone",
    "size_range",
    "segment",
    "annual_revenue",
    "tax_registration_number",
    "description",
  ],
  deals: ["name", "status", "value", "currency", "probability", "expected_close_date", "description"],
  products: [
    "name",
    "item_type",
    "sku",
    "status",
    "unit_price",
    "currency",
    "tax_rate",
    "tax_category",
    "unit",
    "max_discount_percent",
    "description",
  ],
} as const;
export type DirectoryEntity = keyof typeof directoryFields;
export type DirectoryField = (typeof directoryFields)[DirectoryEntity][number];
export const safePageSize = 25;
export const maxSafePage = 801;
export const projectionResponse = z.object({
  rows: z.array(z.object({ id: z.uuid() }).catchall(z.unknown())),
  hasMore: z.boolean(),
});
export const recordId = z.uuid();

export function needsSafeDirectory(ctx: Pick<WorkspaceContext, "role" | "fieldPermissions">) {
  return !ctx.role.is_superuser && ctx.fieldPermissions.some((rule) => rule.access === "hidden");
}
export function safeDirectoryPage(raw: unknown) {
  if (typeof raw !== "string" || !/^[1-9][0-9]{0,2}$/.test(raw)) return 1;
  return Math.min(Number(raw), maxSafePage);
}
export function visibleDirectoryFields(entity: DirectoryEntity, row: Record<string, unknown>) {
  return directoryFields[entity].flatMap((key) => {
    const value = row[key];
    return typeof value === "string" || typeof value === "number" || typeof value === "boolean" ? [{ key, value }] : [];
  });
}
