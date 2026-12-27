import { z } from "zod";
const name = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .refine((value) => ![...value].some((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127));
export const dealCompetitorNames = z
  .array(name)
  .max(10)
  .refine((names) => new Set(names.map((value) => value.toLowerCase())).size === names.length);
export const dealCompetitorProjection = z.object({
  names: dealCompetitorNames,
  revision: z.int().nonnegative().max(2147483647),
  editable: z.boolean(),
});
export function parseDealCompetitorDraft(input: unknown) {
  if (typeof input !== "string" || input.length > 1500) return null;
  const names = input
    .split(/\r?\n/)
    .map((value) => value.trim())
    .filter(Boolean);
  const parsed = dealCompetitorNames.safeParse(names);
  return parsed.success ? parsed.data : null;
}
