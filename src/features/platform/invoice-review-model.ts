type Amount = number | string;

export function verifyInvoiceSettlement(
  invoice: { total: Amount; amount_paid: Amount; credit_total: Amount; balance_due: Amount },
  payments: readonly { amount: Amount }[],
  credits: readonly { amount: Amount }[],
  counts: { payments: number | null; credits: number | null },
) {
  if (counts.payments !== payments.length || counts.credits !== credits.length) return "incomplete";
  const cents = (value: Amount) => Math.round(Number(value) * 100);
  const sum = (rows: readonly { amount: Amount }[]) => rows.reduce((total, row) => total + cents(row.amount), 0);
  const paid = cents(invoice.amount_paid);
  const credited = cents(invoice.credit_total);
  return paid === sum(payments) &&
    credited === sum(credits) &&
    cents(invoice.total) - paid - credited === cents(invoice.balance_due)
    ? "matches"
    : "mismatch";
}
