import { z } from "zod";
import { CURRENCIES } from "@/config/site";

const input = z.object({
  invoice: z.string().trim().min(1).max(120),
  currency: z.enum(CURRENCIES),
  amount: z
    .string()
    .trim()
    .regex(/^\d{1,12}(?:\.\d{1,3})?$/),
  date: z.iso.date(),
});
export function statementEntry(fields: unknown) {
  const result = input.safeParse(fields);
  if (!result.success) return null;
  const { amount, currency, ...rest } = result.data;
  const [whole, fraction = ""] = amount.split(".");
  const scale = ["KWD", "BHD", "OMR"].includes(currency) ? 3 : 2;
  if (fraction.length > scale || /[1-9]/.test(fraction.slice(2))) return null;
  const minorUnits = Number(whole) * 10 ** scale + Number(fraction.padEnd(scale, "0"));
  if (!Number.isSafeInteger(minorUnits) || minorUnits <= 0) return null;
  return { ...rest, currency, decimal: whole + "." + fraction.padEnd(2, "0").slice(0, 2), minorUnits };
}
export type ReconciliationState = {
  status:
    | "idle"
    | "invalid"
    | "unavailable"
    | "confirmed"
    | "already_confirmed"
    | "conflict"
    | "invalid_confirmation"
    | "none"
    | "exact"
    | "ambiguous";
};
export function matchStatus(count: number) {
  return count === 0 ? "none" : count === 1 ? "exact" : "ambiguous";
}

export function statementIdentity(source: unknown, line: unknown) {
  if (typeof source !== "string" || typeof line !== "string") return null;
  const account = source.trim().toLowerCase();
  const identifier = line.trim();
  return /^[a-z0-9][a-z0-9._:-]{2,63}$/.test(account) && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/.test(identifier)
    ? { account, identifier }
    : null;
}
