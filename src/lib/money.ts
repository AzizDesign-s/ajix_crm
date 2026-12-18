/**
 * Decimal-safe money arithmetic using BigInt minor units (4 decimal places
 * internally, rounded half away from zero to 2 places), mirroring PostgreSQL
 * NUMERIC round() used by private.quotation_items_compute().
 */

const SCALE = 10000n; // 4 internal decimal places

function parse(value: string | number): bigint {
  const text = typeof value === "number" ? value.toFixed(6) : value.trim();
  if (!/^-?\d+(\.\d+)?$/.test(text)) throw new Error(`Invalid decimal: ${value}`);
  const negative = text.startsWith("-");
  const [whole = "0", fraction = ""] = text.replace("-", "").split(".");
  const frac6 = (fraction + "000000").slice(0, 6);
  // keep 6 digits then round to 4 (half away from zero)
  let units = BigInt(whole) * 1000000n + BigInt(frac6);
  units = roundDiv(units, 100n);
  return negative ? -units : units;
}

function roundDiv(numerator: bigint, denominator: bigint): bigint {
  const negative = numerator < 0n !== denominator < 0n;
  const n = numerator < 0n ? -numerator : numerator;
  const d = denominator < 0n ? -denominator : denominator;
  const q = n / d;
  const r = n % d;
  const rounded = r * 2n >= d ? q + 1n : q;
  return negative ? -rounded : rounded;
}

export function toFixed2(units: bigint): string {
  const negative = units < 0n;
  const abs = negative ? -units : units;
  const cents = roundDiv(abs, 100n);
  const whole = cents / 100n;
  const frac = (cents % 100n).toString().padStart(2, "0");
  return `${negative && cents !== 0n ? "-" : ""}${whole}.${frac}`;
}

export type TaxCategory = "standard" | "zero_rated" | "exempt" | "out_of_scope";

export type LineInput = {
  quantity: string | number;
  unitPrice: string | number;
  discountPercent?: string | number;
  taxRate?: string | number;
  taxCategory?: TaxCategory;
};

export type LineTotals = {
  subtotal: string;
  discount: string;
  tax: string;
  total: string;
};

export function computeLine(
  line: LineInput,
): LineTotals & { raw: { subtotal: bigint; discount: bigint; tax: bigint; total: bigint } } {
  const quantity = parse(line.quantity);
  const price = parse(line.unitPrice);
  const discountPct = parse(line.discountPercent ?? 0);
  const category = line.taxCategory ?? "standard";
  const rate = category === "standard" ? parse(line.taxRate ?? 0) : 0n;

  // Each step rounds once, directly from full precision, to 2 decimals.
  const subtotal = roundDiv(quantity * price, SCALE * 100n) * 100n;
  const discount = roundDiv(subtotal * discountPct, 100n * SCALE * 100n) * 100n;
  const taxable = subtotal - discount;
  const tax = roundDiv(taxable * rate, 100n * SCALE * 100n) * 100n;
  const total = taxable + tax;
  return {
    subtotal: toFixed2(subtotal),
    discount: toFixed2(discount),
    tax: toFixed2(tax),
    total: toFixed2(total),
    raw: { subtotal, discount, tax, total },
  };
}

export function computeDocument(lines: LineInput[]): LineTotals {
  let subtotal = 0n;
  let discount = 0n;
  let tax = 0n;
  let total = 0n;
  for (const line of lines) {
    const r = computeLine(line).raw;
    subtotal += r.subtotal;
    discount += r.discount;
    tax += r.tax;
    total += r.total;
  }
  return { subtotal: toFixed2(subtotal), discount: toFixed2(discount), tax: toFixed2(tax), total: toFixed2(total) };
}

export function isValidMoney(value: string) {
  return /^\d{1,12}(\.\d{1,2})?$/.test(value.trim());
}

export type InvoiceLineInput = {
  quantity: string | number;
  unitPrice: string | number;
  discountAmount?: string | number;
  taxRate?: string | number;
};

/** Mirrors public.save_invoice(): fixed-amount discount, tax on (subtotal − discount). */
export function computeInvoice(lines: InvoiceLineInput[]): LineTotals {
  let subtotal = 0n;
  let discount = 0n;
  let tax = 0n;
  for (const line of lines) {
    const sub = roundDiv(parse(line.quantity) * parse(line.unitPrice), SCALE * 100n) * 100n;
    const disc = roundDiv(parse(line.discountAmount ?? 0), 100n) * 100n;
    const lineTax = roundDiv((sub - disc) * parse(line.taxRate ?? 0), 100n * SCALE * 100n) * 100n;
    subtotal += sub;
    discount += disc;
    tax += lineTax;
  }
  return {
    subtotal: toFixed2(subtotal),
    discount: toFixed2(discount),
    tax: toFixed2(tax),
    total: toFixed2(subtotal - discount + tax),
  };
}
