import { DEFAULT_PAGE_SIZE, PAGE_SIZES } from "@/config/site";

export type SearchParams = Record<string, string | string[] | undefined>;

export type ListParams = {
  page: number;
  pageSize: number;
  sort: string;
  direction: "asc" | "desc";
  q: string;
  filters: Record<string, string>;
  from: number;
  to: number;
};

export function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * Parses list query parameters with an allow-list of sortable columns and
 * filter keys so user input never reaches the query builder unchecked.
 */
export function parseListParams(
  params: SearchParams,
  options: {
    sortable: readonly string[];
    defaultSort: string;
    filters?: readonly string[];
    defaultDirection?: "asc" | "desc";
  },
): ListParams {
  const page = Math.max(1, Math.min(10000, Number.parseInt(first(params.page) ?? "1", 10) || 1));
  const sizeRaw = Number.parseInt(first(params.size) ?? `${DEFAULT_PAGE_SIZE}`, 10);
  const pageSize = (PAGE_SIZES as readonly number[]).includes(sizeRaw) ? sizeRaw : DEFAULT_PAGE_SIZE;
  const sortRaw = first(params.sort) ?? options.defaultSort;
  const sort = options.sortable.includes(sortRaw) ? sortRaw : options.defaultSort;
  const dirRaw = first(params.dir);
  const direction = dirRaw === "asc" || dirRaw === "desc" ? dirRaw : (options.defaultDirection ?? "desc");
  const q = (first(params.q) ?? "").trim().slice(0, 100);
  const filters: Record<string, string> = {};
  for (const key of options.filters ?? []) {
    const value = first(params[key]);
    if (value && /^[\w:.@+-]{1,64}$/.test(value)) filters[key] = value;
  }
  const from = (page - 1) * pageSize;
  return { page, pageSize, sort, direction, q, filters, from, to: from + pageSize - 1 };
}

/** Escapes characters that PostgREST treats specially inside ilike/or filters. */
export function escapeSearch(term: string) {
  return term.replace(/[%_\\]/g, (c) => `\\${c}`).replace(/[,()"]/g, " ");
}

export function buildQueryString(base: SearchParams, patch: Record<string, string | number | null | undefined>) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(base)) {
    const v = first(value);
    if (v) params.set(key, v);
  }
  for (const [key, value] of Object.entries(patch)) {
    if (value === null || value === undefined || value === "") params.delete(key);
    else params.set(key, String(value));
  }
  const s = params.toString();
  return s ? `?${s}` : "";
}

export function parseDateRange(params: SearchParams, defaultDays = 90) {
  const now = new Date();
  const toRaw = first(params.to);
  const fromRaw = first(params.from);
  const to = toRaw && /^\d{4}-\d{2}-\d{2}$/.test(toRaw) ? new Date(`${toRaw}T23:59:59Z`) : now;
  const from =
    fromRaw && /^\d{4}-\d{2}-\d{2}$/.test(fromRaw)
      ? new Date(`${fromRaw}T00:00:00Z`)
      : new Date(to.getTime() - defaultDays * 86400000);
  return { from, to: to < from ? from : to };
}

/** Preset ranges (7/30/90/365 days) used by dashboards and reports. */
export function rangeFromParams(params: Record<string, string | string[] | undefined>, fallback = 90) {
  const raw = Array.isArray(params.range) ? params.range[0] : params.range;
  const days = ["7", "30", "90", "365"].includes(raw ?? "") ? Number(raw) : fallback;
  const to = new Date();
  const from = new Date(to.getTime() - days * 86400000);
  return { from, to, days };
}
