import { z } from "zod";
import type { FieldAccess, WorkspaceContext } from "@/lib/permissions";

const methodFields = {
  email: ["email", "emails", "extra_emails", "email_normalized"],
  phone: ["phone", "phones", "extra_phones", "phone_normalized", "whatsapp"],
} as const;
export type SecondaryMethod = keyof typeof methodFields;
export function secondaryMethodAccess(
  ctx: Pick<WorkspaceContext, "role" | "fieldPermissions">,
  method: SecondaryMethod,
): FieldAccess {
  if (ctx.role.is_superuser) return "edit";
  const rules = ctx.fieldPermissions.filter(
    (r) => r.entity === "contact" && methodFields[method].some((f) => f === r.field),
  );
  return rules.some((r) => r.access === "hidden") ? "hidden" : rules.some((r) => r.access === "read") ? "read" : "edit";
}

const email = z.email().max(254);
const telephone = /^\+?[0-9 ()-]{7,30}$/;

export function parseSecondaryMethods(
  input: string,
  method: SecondaryMethod,
): { values: string[] } | { error: "invalid" | "maximum" } {
  const normalized = new Map<string, string>();
  for (const part of input.split(/[,;\n]+/)) {
    const value = part.trim();
    if (!value) continue;
    if (method === "email") {
      const canonical = value.toLowerCase();
      if (!email.safeParse(canonical).success) return { error: "invalid" };
      normalized.set(canonical, canonical);
    } else {
      const digits = value.replace(/[^0-9]/g, "");
      if (!telephone.test(value) || digits.length < 7 || digits.length > 15) return { error: "invalid" };
      const canonical = (value.startsWith("+") ? "+" : "") + digits;
      normalized.set(canonical, canonical);
    }
    if (normalized.size > 10) return { error: "maximum" };
  }
  return { values: [...normalized.values()] };
}

/** Legacy rows may store {value} objects. Do not echo arbitrary JSON into a form. */
export function secondaryMethodText(input: unknown): string {
  if (!Array.isArray(input)) return "";
  return input
    .flatMap((item: unknown) => {
      if (typeof item === "string") return [item];
      if (item && typeof item === "object" && "value" in item && typeof item.value === "string") return [item.value];
      return [];
    })
    .join(", ");
}
