import { z } from "zod";
export const helpSearchRows = z
  .array(
    z.object({ id: z.uuid(), label: z.string().min(1).max(140), sublabel: z.string().max(140).nullable() }).strict(),
  )
  .max(5);
export const workspaceHelpSearchLabel = (locale: string) => (locale === "ar" ? "مقالات المساعدة" : "Help articles");
export function workspaceHelpSearchHref(value: string) {
  const id = z.uuid().safeParse(value);
  return id.success ? "/app/help?article=" + encodeURIComponent(id.data) : "/app/help";
}
