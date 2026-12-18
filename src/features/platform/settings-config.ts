import { z } from "zod";
import { CURRENCIES, TIMEZONES } from "@/config/site";

const https = z
  .string()
  .trim()
  .max(300)
  .refine((v) => {
    if (!v) return true;
    try {
      const url = new URL(v);
      return url.protocol === "https:" && Boolean(url.hostname) && !url.username && !url.password;
    } catch {
      return false;
    }
  }, "Use a valid HTTPS URL");
const email = z
  .string()
  .trim()
  .max(254)
  .refine((v) => !v || z.email().safeParse(v).success, "Enter a valid email");
export const identitySchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    company: z.string().trim().min(2).max(120),
    website: https,
    support_email: email,
    trn: z.string().trim().max(40),
  })
  .strict();
export const legalSchema = z.object({ terms_url: https, privacy_url: https, dpa_url: https }).strict();
export const regionalSchema = z
  .object({
    default_currency: z.enum(CURRENCIES),
    default_timezone: z.enum(TIMEZONES),
    default_locale: z.enum(["en", "ar"]),
  })
  .strict();
export const billingDefaultsSchema = z.object({ invoice_due_days: z.coerce.number().int().min(1).max(365) }).strict();
export const generalSettingsSchema = identitySchema.extend(legalSchema.shape).strict();
export const regionalDefaults = {
  default_currency: "AED",
  default_timezone: "Asia/Dubai",
  default_locale: "en",
} as const;
export const invoiceDefaults = { invoice_due_days: 14 } as const;

export function regionalConfig(value: unknown) {
  const data = typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
  const parsed = regionalSchema.safeParse(
    Object.fromEntries(Object.entries(regionalDefaults).map(([k, v]) => [k, data[k] ?? v])),
  );
  return parsed.success ? parsed.data : regionalDefaults;
}
export function billingDefaults(value: unknown) {
  const parsed = billingDefaultsSchema.safeParse(value);
  return parsed.success ? parsed.data : invoiceDefaults;
}
