import type { ZodType } from "zod";

type Def = { type: string; innerType?: ZodType; in?: ZodType; out?: ZodType; options?: ZodType[] };
const def = (schema: ZodType) => (schema as unknown as { _zod: { def: Def } })._zod.def;

/** The server's own length limit for a text field, so the counter can never disagree with validation. */
export function fieldMaxLength(schema: ZodType, name: string): number | null {
  let node: ZodType | undefined = schema;
  while (node && def(node).type === "pipe") node = def(node).in;
  const shape = (node as unknown as { shape?: Record<string, ZodType> } | undefined)?.shape;
  const field = shape && Object.hasOwn(shape, name) ? shape[name] : undefined;
  return field ? textLimit(field, 0) : null;
}

function textLimit(schema: ZodType, depth: number): number | null {
  if (depth > 8) return null;
  const d = def(schema);
  if (d.type === "string") return (schema as unknown as { maxLength: number | null }).maxLength ?? null;
  for (const next of [d.innerType, d.in, d.out, ...(d.options ?? [])]) {
    const limit = next ? textLimit(next, depth + 1) : null;
    if (limit !== null) return limit;
  }
  return null;
}
