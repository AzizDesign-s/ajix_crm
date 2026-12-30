import { z } from "zod";
import { currency, date, quotationItemSchema, requiredText, text, uuid } from "@/lib/validation/schemas";

/** Invoices an organization sends to its own customers. Subscription invoices from AJIX live under Billing. */
export const salesInvoiceStatuses = ["draft", "issued", "partially_paid", "paid", "void"] as const;
export type SalesInvoiceStatus = (typeof salesInvoiceStatuses)[number];
export const salesInvoiceFilters = ["draft", "open", "overdue", "paid", "void"] as const;
export const paymentMethods = ["bank_transfer", "card", "cash", "cheque", "other"] as const;

export const salesInvoiceSchema = z
  .object({
    title: requiredText(200),
    currency,
    company_id: uuid,
    contact_id: uuid,
    deal_id: uuid,
    issue_date: date,
    due_date: date,
    terms: text(10000),
    customer_notes: text(5000),
    payment_details: text(2000),
    items: z.array(quotationItemSchema).min(1, "Add at least one line item.").max(200),
  })
  .refine((value) => !value.issue_date || !value.due_date || value.due_date >= value.issue_date, {
    message: "The due date must be on or after the invoice date.",
    path: ["due_date"],
  });

export const salesPaymentSchema = z.object({
  amount: z.coerce.number().positive("Enter an amount above zero.").max(999999999999).multipleOf(0.01),
  method: z.enum(paymentMethods),
  paid_on: date,
  reference: text(120),
  notes: text(500),
  request_id: z.uuid(),
});

export const reasonSchema = z.string().trim().min(3, "Give a short reason.").max(500);

export const salesInvoiceSettingsSchema = z.object({
  prefix: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9-]{1,10}$/, "Use 1 to 10 capital letters, digits or dashes."),
  due_days: z.coerce.number().int().min(0).max(365),
  terms: z.string().trim().max(10000),
  payment_details: z.string().trim().max(2000),
});
export type SalesInvoiceSettings = z.infer<typeof salesInvoiceSettingsSchema>;
export function salesInvoiceSettings(raw: unknown): SalesInvoiceSettings {
  const saved = (raw ?? {}) as Partial<Record<keyof SalesInvoiceSettings, unknown>>;
  const days = Number(saved.due_days ?? 30);
  return {
    prefix: typeof saved.prefix === "string" && saved.prefix ? saved.prefix : "INV",
    due_days: Number.isInteger(days) && days >= 0 && days <= 365 ? days : 30,
    terms: typeof saved.terms === "string" ? saved.terms : "",
    payment_details: typeof saved.payment_details === "string" ? saved.payment_details : "",
  };
}

const party = z.object({
  name: z.string().nullish(),
  contact: z.string().nullish(),
  address: z.string().nullish(),
  trn: z.string().nullish(),
  email: z.string().nullish(),
  phone: z.string().nullish(),
  website: z.string().nullish(),
});
export const salesInvoiceParties = z.object({ issuer: party, customer: party.nullable() });
export const salesInvoiceRights = z.object({
  edit: z.boolean(),
  issue: z.boolean(),
  pay: z.boolean(),
  correct: z.boolean(),
});

/** Today on the workspace's own calendar, as yyyy-MM-dd. */
export function workspaceToday(timezone: string, now = new Date()) {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}
export function addDays(day: string, days: number) {
  return new Date(Date.parse(day + "T00:00:00Z") + days * 86_400_000).toISOString().slice(0, 10);
}

/** What people see: an unpaid invoice past its due date is overdue, also when part of it is paid. */
export function salesInvoiceState(status: string, dueDate: string | null, today: string) {
  return (status === "issued" || status === "partially_paid") && dueDate && dueDate < today
    ? ("overdue" as const)
    : (status as SalesInvoiceStatus);
}
