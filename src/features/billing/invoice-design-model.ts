/** The looks a person can choose for an invoice PDF. The figures and wording are the same in all of them. */
export const invoiceDesigns = ["midnight", "executive", "minimal", "classic"] as const;
export type InvoiceDesign = (typeof invoiceDesigns)[number];
export const invoiceDesignKey = "ajix-invoice-design";

export const invoiceDesign = (value: string | null | undefined): InvoiceDesign =>
  invoiceDesigns.find((design) => design === value) ?? "midnight";
