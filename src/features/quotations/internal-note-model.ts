import { z } from "zod";

export const quotationVersionPublicColumns =
  "id,organization_id,quotation_id,version_no,status,is_locked,issue_date,valid_until,terms,customer_notes,subtotal,discount_total,tax_total,total,submitted_by,submitted_at,approved_by,approved_at,created_by,created_at,updated_at";

export const quotationInternalNote = z.object({ note: z.string().nullable(), canEdit: z.boolean() });
export type QuotationNoteAccess = "hidden" | "read" | "edit";

export function editableQuotationInternalNote(access: QuotationNoteAccess, value: string) {
  return access === "edit" ? { internal_notes: value.trim() || null } : {};
}
