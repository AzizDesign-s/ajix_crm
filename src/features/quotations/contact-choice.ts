import type { Option } from "@/components/ui/select";

export type ContactOption = Option & { company_id?: string | null };

/** With a company chosen, only its own people and people without a company are offered. */
export function contactsForCompany(contacts: readonly ContactOption[], company: string, current: string) {
  if (!company) return [...contacts];
  const own = contacts.filter((contact) => contact.company_id === company);
  const loose = contacts.filter(
    (contact) => contact.company_id !== company && (!contact.company_id || contact.value === current),
  );
  return [...own, ...loose];
}

/** The contact to keep after the company changes: never somebody from another company. */
export function contactAfterCompany(contacts: readonly ContactOption[], company: string, current: string) {
  const other = contacts.find((contact) => contact.value === current)?.company_id;
  return company && other && other !== company ? "" : current;
}
