import { z } from "zod";
import { can, fieldAccess, type WorkspaceContext } from "@/lib/permissions";

export const conversionParents = ["contacts", "companies"] as const;
export type ConversionParent = (typeof conversionParents)[number];

/** Only show this relationship when both the parent and lead relationship/identity fields are readable. */
export function conversionLeadAccess(ctx: WorkspaceContext, parent: ConversionParent) {
  const entity = parent === "contacts" ? "contact" : "company";
  const parentFields = parent === "contacts" ? ["id", "source_lead_id"] : ["id"];
  const relationFields =
    parent === "contacts" ? ["contact_id", "converted_contact_id"] : ["company_id", "converted_company_id"];
  return (
    can(ctx, `${parent}.read`) &&
    can(ctx, "leads.read") &&
    parentFields.every((field) => fieldAccess(ctx, entity, field) !== "hidden") &&
    ["id", "lead_id", ...relationFields].every((field) => fieldAccess(ctx, "lead", field) !== "hidden")
  );
}

export function conversionLeadNamesVisible(ctx: WorkspaceContext) {
  return ["full_name", "first_name", "last_name"].every((field) => fieldAccess(ctx, "lead", field) !== "hidden");
}
const conversionLeadRows = z
  .array(
    z.object({ lead_id: z.uuid(), leads: z.object({ id: z.uuid(), full_name: z.string().nullable().optional() }) }),
  )
  .max(6);
export function conversionLeadProjection(data: unknown, namesVisible: boolean) {
  const parsed = conversionLeadRows.safeParse(data);
  if (
    !parsed.success ||
    parsed.data.some((row) => row.lead_id !== row.leads.id) ||
    new Set(parsed.data.map((row) => row.lead_id)).size !== parsed.data.length
  )
    return null;
  return parsed.data.map((row) => ({ id: row.lead_id, name: namesVisible ? (row.leads.full_name ?? null) : null }));
}
