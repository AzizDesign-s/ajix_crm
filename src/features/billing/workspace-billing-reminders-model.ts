import { calendarAddDays } from "@/features/calendar/calendar-time";
import { z } from "zod";
import { invoiceAging } from "@/features/platform/billing-aging";

export const reminderStatuses = ["issued", "partially_paid", "overdue"] as const;
const invoice = z.object({
  id: z.uuid().optional(),
  invoice_number: z.string().min(1).max(120),
  status: z.enum(["issued", "partially_paid", "paid", "overdue", "void"]),
  due_date: z.iso.date(),
  currency: z.string().length(3),
  balance_due: z.union([z.number().finite(), z.string().regex(/^-?\d+(?:\.\d+)?$/)]),
});
export function reminderDate(now: Date) {
  return invoiceAging("current", now)?.start ?? "";
}
export function reminderThrough(today: string) {
  return calendarAddDays(today, 7);
}
export function billingReminderRows(raw: unknown, today: string) {
  const parsed = z.array(invoice).max(25).safeParse(raw);
  if (!parsed.success || !z.iso.date().safeParse(today).success) return null;
  return parsed.data
    .filter(
      (row) =>
        reminderStatuses.some((status) => status === row.status) &&
        Number.isFinite(Number(row.balance_due)) &&
        Number(row.balance_due) > 0 &&
        row.due_date <= reminderThrough(today),
    )
    .sort((a, b) => a.due_date.localeCompare(b.due_date) || a.invoice_number.localeCompare(b.invoice_number))
    .map((row) => ({ ...row, overdue: row.due_date < today, upcoming: row.due_date > today }));
}
