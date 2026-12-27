import { validCompanyClassification } from "./company-classification";
import { escapeSearch } from "./list-params";

const CONFIG = {
  leads: {
    permission: "leads.export",
    fieldEntity: "lead",
    columns:
      "id, first_name, last_name, email, phone, whatsapp, company_name, job_title, priority, score, estimated_value, currency, city, country, owner_id, created_at, converted_at",
    search: ["full_name", "email", "phone", "company_name"],
    filters: { status: "status_id", source: "source_id", owner: "owner_id", priority: "priority" },
    sortable: ["created_at", "full_name", "score", "estimated_value", "next_follow_up_at", "priority"],
    defaultSort: "created_at",
  },
  contacts: {
    permission: "contacts.export",
    fieldEntity: "contact",
    columns: "id, first_name, last_name, email, phone, job_title, department, preferred_channel, owner_id, created_at",
    search: ["full_name", "email", "phone", "job_title"],
    filters: { owner: "owner_id", company: "company_id" },
    sortable: ["created_at", "full_name", "email"],
    defaultSort: "created_at",
  },
  companies: {
    permission: "companies.export",
    fieldEntity: "company",
    columns:
      "id, name, legal_name, industry, website, email, phone, size_range, segment, tax_registration_number, owner_id, created_at",
    search: ["name", "industry", "segment", "website"],
    filters: { owner: "owner_id", segment: "segment", industry: "industry", size: "size_range" },
    sortable: ["created_at", "name", "industry", "annual_revenue"],
    defaultSort: "name",
  },
  deals: {
    permission: "deals.export",
    fieldEntity: "deal",
    columns:
      "id, name, status, value, currency, probability, expected_close_date, won_at, lost_at, lost_reason, owner_id, created_at",
    search: ["name"],
    filters: { status: "status", owner: "owner_id", pipeline: "pipeline_id", stage: "stage_id" },
    sortable: ["created_at", "name", "value", "expected_close_date", "probability"],
    defaultSort: "created_at",
  },
  products: {
    permission: "products.export",
    fieldEntity: "product",
    columns: "id, item_type, name, sku, unit_price, currency, tax_rate, tax_category, unit, status, created_at",
    search: ["name", "sku", "description"],
    filters: { type: "item_type", status: "status", category: "category_id" },
    sortable: ["name", "unit_price", "created_at", "sku"],
    defaultSort: "name",
  },
} as const;

export type WorkspaceExportEntity = keyof typeof CONFIG;
export const MAX_WORKSPACE_EXPORT_ROWS = 20000;
export const WORKSPACE_EXPORT_PAGE_SIZE = 500;

export function planWorkspaceExport(
  entity: WorkspaceExportEntity,
  params: URLSearchParams,
  hidden: ReadonlySet<string>,
  userId: string,
) {
  const config = CONFIG[entity];
  const blocked = (column: string) =>
    hidden.has(column) ||
    (["full_name", "first_name", "last_name"].includes(column) &&
      ["full_name", "first_name", "last_name"].some((name) => hidden.has(name)));
  const requestedSort = params.get("sort");
  const sortable: readonly string[] = config.sortable;
  if (requestedSort && sortable.includes(requestedSort) && blocked(requestedSort))
    return { error: "forbidden" } as const;
  const sort =
    requestedSort && sortable.includes(requestedSort)
      ? requestedSort
      : blocked(config.defaultSort)
        ? "id"
        : config.defaultSort;
  const requestedDirection = params.get("dir");
  const direction =
    requestedDirection === "asc" || requestedDirection === "desc"
      ? requestedDirection
      : entity === "companies" || entity === "products"
        ? "asc"
        : "desc";
  const filters: [string, string, string][] = [];
  for (const [param, column] of Object.entries(config.filters)) {
    const raw = params.get(param);
    if (!raw) continue;
    if (blocked(column)) return { error: "forbidden" } as const;
    if (
      !(entity === "companies" && (param === "industry" || param === "segment")
        ? validCompanyClassification(param, raw)
        : /^[\w:.@+-]{1,64}$/.test(raw))
    )
      return { error: "invalid" } as const;
    filters.push([param, column, param === "owner" && raw === "me" ? userId : raw]);
  }
  const requestedView = entity === "leads" ? (params.get("view") ?? "active") : null;
  if (requestedView !== null && !["active", "converted", "archived", "all"].includes(requestedView))
    return { error: "invalid" } as const;
  if (
    (requestedView === "active" && (blocked("archived_at") || blocked("converted_at"))) ||
    (requestedView === "converted" && blocked("converted_at")) ||
    (requestedView === "archived" && blocked("archived_at"))
  )
    return { error: "forbidden" } as const;
  const q = (params.get("q") ?? "").trim().slice(0, 100);
  const search = config.search.filter((column) => !blocked(column));
  if (q && search.length === 0) return { error: "forbidden" } as const;
  const columns = config.columns.split(", ").filter((column) => !blocked(column));
  return {
    config,
    sort,
    direction,
    filters,
    q,
    search,
    view: requestedView,
    columns,
    headers: columns.filter((key) => key !== "owner_id").concat(columns.includes("owner_id") ? ["owner"] : []),
  } as const;
}

export type ExportPageRow = Record<string, unknown>;

export function appendWorkspaceExportPage(
  previous: ExportPageRow[],
  seen: Set<string>,
  batch: ExportPageRow[],
  expected: number,
) {
  if (previous.length + batch.length > expected || (!batch.length && previous.length < expected)) return false;
  for (const row of batch) {
    if (typeof row.id !== "string" || seen.has(row.id)) return false;
    seen.add(row.id);
    previous.push(row);
  }
  return true;
}

/** Match the list view's treatment of terms emptied by the common search encoder. */
export function workspaceExportSearch(q: string, columns: readonly string[]) {
  const term = escapeSearch(q);
  return term.trim() && columns.length ? columns.map((column) => `${column}.ilike.%${term}%`).join(",") : null;
}
