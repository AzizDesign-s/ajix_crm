import { z } from "zod";

export const numberYears = ["full", "short", "none"] as const;
export const quotationNumbering = z
  .object({
    year: z.enum(numberYears),
    digits: z.number().int().min(3).max(8),
    next: z.number().int().min(1),
    example: z.string().min(1),
  })
  .strict();
export type QuotationNumbering = z.infer<typeof quotationNumbering>;
export const numberingInput = z
  .object({
    year: z.enum(numberYears),
    digits: z.number().int().min(3).max(8),
    next: z.number().int().min(1).max(9_999_999).nullable(),
  })
  .strict();

/** Dark colours only, so the white table heading stays readable. */
export const designAccents = {
  navy: "#142844",
  indigo: "#3f37b8",
  green: "#14532d",
  burgundy: "#7a1f3d",
  charcoal: "#27272a",
} as const;
export type DesignAccent = keyof typeof designAccents;
const footer = z
  .string()
  .trim()
  .max(160)
  .refine((value) => !/\p{Cc}/u.test(value));
export const designInput = z
  .object({
    accent: z.enum(Object.keys(designAccents) as [DesignAccent, ...DesignAccent[]]),
    logo: z.boolean(),
    tax_number: z.boolean(),
    discount: z.boolean(),
    signature: z.boolean(),
    footer,
    footer_ar: footer,
  })
  .strict();
export type QuotationDesign = z.infer<typeof designInput>;
export const defaultQuotationDesign: QuotationDesign = {
  accent: "navy",
  logo: true,
  tax_number: true,
  discount: true,
  signature: false,
  footer: "",
  footer_ar: "",
};

/** Missing or damaged settings fall back to the standard design. */
export function quotationDesign(value: unknown): QuotationDesign {
  const parsed = designInput.safeParse(value);
  return parsed.success ? parsed.data : defaultQuotationDesign;
}
