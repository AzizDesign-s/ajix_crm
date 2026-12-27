import { z } from "zod";

export const businessLicenseDate = z.iso.date().refine((value) => !value.startsWith("0000"));
const fields = z.object({
  legal_name: z.string().trim().max(160),
  business_type: z.string().trim().max(100),
  company_size: z.enum(["", "1-10", "11-50", "51-200", "201-500", "501+"]),
  trade_license_number: z.string().trim().max(80),
  trade_license_authority: z.string().trim().max(160),
  trade_license_expiry: z.union([z.literal(""), businessLicenseDate]),
  billing_address: z.string().trim().max(300),
  country: z.string().trim().max(100).optional(),
  emirate_region: z.string().trim().max(100).optional(),
});
export const businessProfileInput = fields.extend({
  revision: z
    .string()
    .regex(/^(0|[1-9]\d{0,9})$/)
    .transform(Number)
    .pipe(z.number().int().max(2147483647)),
});
export const businessProfileSnapshot = z.object({
  details: fields.partial(),
  revision: z.number().int().min(0).max(2147483647),
});
