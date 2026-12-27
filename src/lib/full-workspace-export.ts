/** Every sheet of the full workspace export. Column names are the database's own, so a file can be matched back. */
export const FULL_EXPORT_SHEETS = [
  {
    key: "leads",
    columns:
      "id,first_name,last_name,email,phone,whatsapp,company_name,job_title,website,status_id,source_id,campaign_id,priority,score,estimated_value,currency,country,city,address,description,next_follow_up_at,last_contacted_at,qualified_at,disqualified_reason,converted_at,archived_at,owner_id,custom_fields,created_at,updated_at",
  },
  {
    key: "contacts",
    columns:
      "id,first_name,last_name,email,emails,phone,phones,whatsapp,job_title,department,company_id,preferred_channel,do_not_contact,address,source_lead_id,archived_at,owner_id,custom_fields,created_at,updated_at",
  },
  {
    key: "companies",
    columns:
      "id,name,legal_name,industry,website,email,phone,size_range,segment,annual_revenue,tax_registration_number,addresses,description,archived_at,owner_id,custom_fields,created_at,updated_at",
  },
  {
    key: "deals",
    columns:
      "id,name,pipeline_id,stage_id,status,value,currency,probability,expected_close_date,contact_id,company_id,lead_id,description,won_at,lost_at,lost_reason,lost_reason_notes,owner_id,custom_fields,created_at,updated_at",
  },
  {
    key: "products",
    columns:
      "id,item_type,name,sku,description,category_id,unit_price,currency,tax_rate,tax_category,unit,max_discount_percent,status,owner_id,custom_fields,created_at,updated_at",
  },
  {
    key: "quotations",
    columns:
      "id,quote_number,title,deal_id,contact_id,company_id,currency,current_version_id,latest_version_no,internal_status,customer_status,sent_at,responded_at,owner_id,created_at,updated_at",
  },
  {
    key: "quotation_versions",
    columns:
      "id,quotation_id,version_no,status,issue_date,valid_until,terms,customer_notes,subtotal,discount_total,tax_total,total,submitted_at,approved_at,created_at",
    live: false,
  },
  {
    key: "quotation_items",
    columns:
      "id,version_id,product_id,item_type,name,description,quantity,unit,unit_price,discount_percent,tax_rate,tax_category,line_subtotal,line_discount,line_tax,line_total,sort_order",
    live: false,
  },
  {
    key: "activities",
    columns:
      "id,type,subject,description,status,priority,due_at,start_at,end_at,all_day,lead_id,contact_id,company_id,deal_id,quotation_id,recurrence,completed_at,owner_id,created_at",
  },
  {
    key: "notes",
    columns: "id,body,is_pinned,lead_id,contact_id,company_id,deal_id,quotation_id,owner_id,created_at,updated_at",
  },
] as const satisfies readonly { key: string; columns: string; live?: false }[];

export type FullExportKey = (typeof FULL_EXPORT_SHEETS)[number]["key"];
/** The whole file is built in memory, so it has one shared limit. */
export const MAX_FULL_EXPORT_ROWS = 40_000;

/** Readable names beside the identifiers they belong to. */
export const NAMED_COLUMNS = {
  owner_id: "owner",
  status_id: "lead_status",
  source_id: "lead_source",
  pipeline_id: "pipeline",
  stage_id: "stage",
} as const;
export type ExportNames = Record<keyof typeof NAMED_COLUMNS, ReadonlyMap<string, string>>;
const isNamed = (column: string): column is keyof typeof NAMED_COLUMNS => Object.hasOwn(NAMED_COLUMNS, column);

/** One sheet: identifiers followed by names, and each custom field in a column of its own. */
export function fullExportTable(columns: string, records: Record<string, unknown>[], names: ExportNames) {
  const custom = new Set<string>();
  for (const record of records)
    if (record.custom_fields && typeof record.custom_fields === "object")
      for (const key of Object.keys(record.custom_fields)) custom.add(key);
  const header = columns
    .split(",")
    .flatMap((column) =>
      column === "custom_fields"
        ? [...custom].sort().map((key) => "custom." + key)
        : isNamed(column)
          ? [column, NAMED_COLUMNS[column]]
          : [column],
    );
  const rows = records.map((record) => {
    const row: Record<string, unknown> = { ...record };
    delete row.custom_fields;
    for (const key of custom)
      row["custom." + key] = (record.custom_fields as Record<string, unknown> | null)?.[key] ?? null;
    for (const column of Object.keys(NAMED_COLUMNS) as (keyof typeof NAMED_COLUMNS)[])
      if (record[column]) row[NAMED_COLUMNS[column]] = names[column].get(String(record[column])) ?? "";
    return row;
  });
  return { header, rows };
}
