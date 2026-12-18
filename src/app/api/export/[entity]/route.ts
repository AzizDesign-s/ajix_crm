import { NextResponse } from "next/server";
import { z } from "zod";
import { memberNameMap } from "@/features/crm/lookups";
import { resolveWorkspace } from "@/lib/auth/workspace";
import { toCsv } from "@/lib/csv";
import { jsonError, requestIdOf } from "@/lib/http";
import { escapeSearch } from "@/lib/list-params";
import { logger } from "@/lib/logger";
import { can, redactFields } from "@/lib/permissions";
import { rateLimit } from "@/lib/security/rate-limit";
import { createClient } from "@/lib/supabase/server";

const CONFIG = {
  leads: {
    permission: "leads.export",
    fieldEntity: "lead",
    select:
      "id, first_name, last_name, email, phone, whatsapp, company_name, job_title, priority, score, estimated_value, currency, city, country, owner_id, created_at, converted_at",
    search: ["full_name", "email", "phone", "company_name"],
    filters: { status: "status_id", source: "source_id", owner: "owner_id", priority: "priority" },
  },
  contacts: {
    permission: "contacts.export",
    fieldEntity: "contact",
    select: "id, first_name, last_name, email, phone, job_title, department, preferred_channel, owner_id, created_at",
    search: ["full_name", "email", "phone"],
    filters: { owner: "owner_id", company: "company_id" },
  },
  companies: {
    permission: "companies.export",
    fieldEntity: "company",
    select:
      "id, name, legal_name, industry, website, email, phone, size_range, segment, tax_registration_number, owner_id, created_at",
    search: ["name"],
    filters: { owner: "owner_id", industry: "industry" },
  },
  deals: {
    permission: "deals.export",
    fieldEntity: "deal",
    select:
      "id, name, status, value, currency, probability, expected_close_date, won_at, lost_at, lost_reason, owner_id, created_at",
    search: ["name"],
    filters: { status: "status", owner: "owner_id", pipeline: "pipeline_id", stage: "stage_id" },
  },
  products: {
    permission: "products.export",
    fieldEntity: "product",
    select: "id, item_type, name, sku, unit_price, currency, tax_rate, tax_category, unit, status, created_at",
    search: ["name", "sku"],
    filters: { type: "item_type", status: "status" },
  },
} as const;

/**
 * Permission-checked CSV export. Rows are fetched with the user's session so
 * RLS limits the export to records they can see; hidden fields are removed;
 * every export is written to the audit log.
 */
export async function GET(request: Request, { params }: { params: Promise<{ entity: string }> }) {
  const requestId = requestIdOf(request);
  const { entity } = await params;
  const parsed = z.enum(["leads", "contacts", "companies", "deals", "products"]).safeParse(entity);
  if (!parsed.success) return jsonError(404, "not_found", "Unknown export", requestId);
  const config = CONFIG[parsed.data];

  const resolution = await resolveWorkspace();
  if (!resolution.ok) return jsonError(resolution.status, "unauthorized", "Sign in to export data.", requestId);
  const ctx = resolution.ctx;
  if (!can(ctx, config.permission))
    return jsonError(403, "forbidden", "You do not have permission to export this data.", requestId);
  if (!(await rateLimit(`export:${ctx.userId}`, 20, 3600)))
    return jsonError(429, "rate_limited", "Export limit reached. Try again later.", requestId);

  const url = new URL(request.url);
  const supabase = await createClient();
  const table: string = parsed.data;
  const columnsSelect: string = config.select;
  let query = supabase.from(table).select(columnsSelect).eq("organization_id", ctx.organization.id).limit(20000);
  if (parsed.data !== "products") query = query.is("deleted_at", null);
  for (const [param, column] of Object.entries(config.filters)) {
    const value = url.searchParams.get(param);
    if (value && /^[\w:.@+-]{1,64}$/.test(value)) query = query.eq(column, value === "me" ? ctx.userId : value);
  }
  const q = url.searchParams.get("q");
  if (q) {
    const term = escapeSearch(q.slice(0, 100));
    query = query.or(config.search.map((c) => `${c}.ilike.%${term}%`).join(","));
  }
  const { data, error } = await query.order("created_at", { ascending: false });
  if (error) {
    logger.error("export failed", { requestId, error: error.message });
    return jsonError(500, "export_failed", "Export failed.", requestId);
  }

  const names = await memberNameMap(ctx.organization.id);
  const rows = ((data ?? []) as unknown as Record<string, unknown>[]).map((r) => {
    const redacted = redactFields(ctx, config.fieldEntity, r);
    return "owner_id" in redacted ? { ...redacted, owner: names.get(String(redacted.owner_id)) ?? "" } : redacted;
  });
  const columns = Object.keys(rows[0] ?? Object.fromEntries(config.select.split(",").map((c) => [c.trim(), ""])))
    .filter((k) => k !== "owner_id")
    .map((key) => ({ key, label: key }));

  await supabase.rpc("log_data_export", {
    p_org: ctx.organization.id,
    p_entity: parsed.data,
    p_rows: rows.length,
    p_filters: Object.fromEntries(url.searchParams.entries()),
  });
  logger.info("export", {
    requestId,
    entity: parsed.data,
    rows: rows.length,
    org: ctx.organization.id,
    user: ctx.userId,
  });

  return new NextResponse(toCsv(columns, rows), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${parsed.data}-${new Date().toISOString().slice(0, 10)}.csv"`,
      "x-request-id": requestId,
    },
  });
}
