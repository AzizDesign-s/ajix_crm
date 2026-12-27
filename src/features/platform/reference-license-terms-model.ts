import { z } from "zod";
export const licenseKeys = ["full", "lite", "billing"] as const;
const amount = z.number().int().nonnegative().max(99999999999999).nullable();
const capacity = z.number().int().nonnegative().max(2147483647).nullable();
export const referenceTerms = z.object({
  version: z.number().int().positive(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  published: z.boolean(),
  terms: z
    .array(
      z.object({
        license_key: z.enum(licenseKeys),
        seat_capacity: capacity,
        monthly_price_minor: amount,
        annual_price_minor: amount,
      }),
    )
    .max(3),
});
function integer(input: unknown, schema: typeof amount) {
  if (typeof input !== "string") return undefined;
  if (input.trim() === "") return null;
  if (!/^\d{1,14}$/.test(input.trim())) return undefined;
  const result = schema.safeParse(Number(input.trim()));
  return result.success ? result.data : undefined;
}
export function referenceTermInput(version: string, fields: FormData) {
  const id = z.uuid().safeParse(version);
  const key = z.enum(licenseKeys).safeParse(fields.get("license"));
  const cap = integer(fields.get("capacity"), capacity);
  const monthly = integer(fields.get("monthly"), amount);
  const annual = integer(fields.get("annual"), amount);
  if (!id.success || !key.success || cap === undefined || monthly === undefined || annual === undefined) return null;
  return { p_version: id.data, p_license: key.data, p_capacity: cap, p_monthly_minor: monthly, p_annual_minor: annual };
}
