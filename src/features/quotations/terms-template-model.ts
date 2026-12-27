import { z } from "zod";
export const quoteTermsTemplate = z.object({
  id: z.uuid(),
  name: z.string(),
  name_ar: z.string(),
  terms: z.string().nullable(),
  validity_days: z.number().int().min(1).max(365),
});
export type QuoteTermsTemplate = z.infer<typeof quoteTermsTemplate>;
export function applyTemplateTerms(issueDate: string, template: QuoteTermsTemplate) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(issueDate)) return null;
  const date = new Date(issueDate + "T00:00:00Z");
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== issueDate) return null;
  date.setUTCDate(date.getUTCDate() + template.validity_days);
  const valid_until = date.toISOString().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(valid_until) ? { terms: template.terms ?? "", valid_until } : null;
}
