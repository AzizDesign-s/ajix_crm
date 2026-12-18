import "server-only";
import type { AttachmentRow, RelatedActivity, TimelineEntry } from "@/components/shared/record-panels";
import { memberNameMap } from "@/features/crm/lookups";
import { createClient } from "@/lib/supabase/server";

type Link = "lead_id" | "contact_id" | "company_id" | "deal_id" | "quotation_id" | "product_id";

/** Loads timeline, related activities and attachments for a record detail page. */
export async function loadRecordPanels(
  orgId: string,
  entityTable: "leads" | "contacts" | "companies" | "deals" | "quotations",
  column: Link,
  id: string,
) {
  const supabase = await createClient();
  const names = await memberNameMap(orgId);
  const [timeline, activities, attachments] = await Promise.all([
    supabase.rpc("record_timeline", { p_entity: entityTable, p_id: id }),
    column === "product_id"
      ? Promise.resolve({ data: [] })
      : supabase
          .from("activities")
          .select("id, type, subject, status, due_at, start_at, owner_id, priority")
          .eq(column, id)
          .is("deleted_at", null)
          .order("status")
          .order("due_at", { ascending: true, nullsFirst: false })
          .limit(50),
    supabase
      .from("attachments")
      .select("id, file_name, mime_type, size_bytes, created_at, owner_id")
      .eq(column, id)
      .is("deleted_at", null)
      .order("created_at", { ascending: false }),
  ]);
  return {
    names: Object.fromEntries(names),
    timeline: ((timeline.data as TimelineEntry[] | null) ?? []).slice(0, 150),
    activities: ((activities.data ?? []) as (RelatedActivity & { owner_id: string | null })[]).map((a) => ({
      ...a,
      owner_name: a.owner_id ? (names.get(a.owner_id) ?? null) : null,
    })),
    attachments: ((attachments.data ?? []) as (AttachmentRow & { owner_id: string | null })[]).map((a) => ({
      ...a,
      owner_name: a.owner_id ? (names.get(a.owner_id) ?? null) : null,
    })),
  };
}
