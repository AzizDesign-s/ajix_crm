import { z } from "zod";
export function documentSearch(raw: unknown) {
  if (raw === undefined || raw === "") return "" as const;
  if (typeof raw !== "string") return null;
  const term = raw.trim();
  return term.length === 0 ? "" : term.length >= 2 && term.length <= 80 ? term : null;
}
export function documentExactId(raw: unknown) {
  if (raw === undefined || raw === "") return "" as const;
  const parsed = z.uuid().safeParse(raw);
  return parsed.success ? parsed.data : null;
}
/** Used only in an atomic PostgREST ilike field, not raw OR expressions. */
export function documentSearchPattern(term: string) {
  return "%" + term.replace(/[%_\\]/g, (c) => "\\" + c) + "%";
}
export function documentListHref(page: number, term: string, id: string) {
  const params = new URLSearchParams();
  if (page > 1) params.set("page", String(page));
  if (term) params.set("q", term);
  if (id) params.set("document", id);
  return "/app/documents" + (params.size ? "?" + params.toString() : "");
}
