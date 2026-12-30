import type { InvoiceLine } from "./invoice-builder";

export type InvoicePackage = { name: string; price: string; annual: boolean };

/** The customer's own package as a ready invoice line. The person still reads and may change every value. */
export function packageLine(pkg: InvoicePackage, locale: string): InvoiceLine {
  const description =
    locale === "ar"
      ? `باقة ${pkg.name} - اشتراك ${pkg.annual ? "سنوي" : "شهري"}`
      : `${pkg.name} package - ${pkg.annual ? "annual" : "monthly"} subscription`;
  return { description, quantity: "1", unit_price: pkg.price, discount_amount: "0", tax_rate: "5" };
}

/** A line nobody has typed in, or one filled in for the organization chosen before, may be replaced. */
export function replaceableLine(line: InvoiceLine, filled: InvoiceLine | null) {
  if (!line.description.trim() && !line.unit_price) return true;
  return (
    filled !== null &&
    (Object.keys(filled) as (keyof InvoiceLine)[]).every((key) => String(line[key]) === String(filled[key]))
  );
}
