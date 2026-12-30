import { z } from "zod";

export const leadMatchList = z.array(
  z.object({
    kind: z.enum(["lead", "contact"]),
    id: z.uuid(),
    name: z.string(),
    created_at: z.string(),
    by_email: z.boolean(),
  }),
);
export type LeadMatch = z.infer<typeof leadMatchList>[number];

/** What is complete enough to look up. A half-typed phone or email would only match by chance. */
export function leadMatchTerms(email: string, phone: string) {
  const mail = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim()) ? email.trim().slice(0, 254) : null;
  const number = phone.replace(/\D/g, "").length >= 7 ? phone.trim().slice(0, 40) : null;
  return mail || number ? { email: mail, phone: number } : null;
}
