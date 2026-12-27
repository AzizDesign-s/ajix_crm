import "server-only";
import type { AttachmentRow, RelatedActivity } from "@/components/shared/record-panels";
import { TIMELINE_LOADED_LIMIT, type TimelineEntry } from "./timeline-filter-model";
import { getLocale } from "next-intl/server";
import {
  getAllPipelines,
  getCampaigns,
  getLeadSources,
  getLeadStatuses,
  getMembers,
  localizedName,
} from "@/features/crm/lookups";
import { relatedActivityStatusAccess } from "@/features/activities/related-activity-status-model";
import type { WorkspaceContext } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

import { collaborationItems } from "./collaboration-model";
import { recordNotesProjection, type NoteFile, type RecordNoteEntity } from "./record-notes-model";

type Link = "lead_id" | "contact_id" | "company_id" | "deal_id" | "quotation_id" | "product_id";

/** Names of the settings a timeline change can point to, in the reader's language. */
async function timelineLabels(orgId: string, table: string, locale: string) {
  const pipelines = table === "deals" ? await getAllPipelines(orgId) : [];
  const stages = pipelines.flatMap((pipeline) => pipeline.stages);
  const settings: { id: string; name: string; name_ar?: string | null }[] =
    table === "leads"
      ? (await Promise.all([getLeadStatuses(orgId), getLeadSources(orgId), getCampaigns(orgId)])).flat()
      : [...pipelines, ...stages];
  return {
    ids: Object.fromEntries(settings.map((row) => [row.id, localizedName(row, locale)])),
    stages: new Map(stages.map((stage) => [stage.name, localizedName(stage, locale)])),
  };
}

/** Loads timeline, related activities and attachments for a record detail page. */
export async function loadRecordPanels(
  ctx: WorkspaceContext,
  entityTable: "leads" | "contacts" | "companies" | "deals" | "quotations",
  column: Link,
  id: string,
) {
  const supabase = await createClient();
  const orgId = ctx.organization.id;
  const [members, labels] = await Promise.all([
    getMembers(orgId),
    getLocale().then((locale) => timelineLabels(orgId, entityTable, locale)),
  ]);
  const stageName = (name: string | null) => (name ? (labels.stages.get(name) ?? name) : name);
  const names = new Map(members.map((member) => [member.user_id, member.name]));
  const teamOwners = new Set(
    members
      .filter(
        (member) =>
          ctx.membership.team_id !== null && member.status === "active" && member.team_id === ctx.membership.team_id,
      )
      .map((member) => member.user_id),
  );
  const entities = {
    leads: "lead",
    contacts: "contact",
    companies: "company",
    deals: "deal",
    quotations: "quotation",
  } as const satisfies Record<string, RecordNoteEntity>;
  const [timeline, activities, attachments, notesResult, collaborationResult, noteFiles] = await Promise.all([
    supabase.rpc("record_timeline", { p_entity: entityTable, p_id: id }),
    column === "product_id"
      ? Promise.resolve({ data: [] })
      : supabase
          .from("activities")
          .select("id, type, subject, status, due_at, start_at, owner_id, priority")
          .eq(column, id)
          .eq("organization_id", orgId)
          .is("deleted_at", null)
          .order("status")
          .order("due_at", { ascending: true, nullsFirst: false })
          .limit(50),
    supabase
      .from("attachments")
      .select("id, file_name, mime_type, size_bytes, created_at, owner_id")
      .eq(column, id)
      .eq("organization_id", orgId)
      .is("deleted_at", null)
      .order("created_at", { ascending: false }),
    supabase.rpc("workspace_record_notes", {
      p_org: orgId,
      p_entity: entities[entityTable],
      p_record: id,
      p_operation: "list",
    }),
    supabase.rpc("workspace_collaboration", { p_org: orgId, p_entity: entities[entityTable], p_record: id }),
    supabase
      .from("attachments")
      .select("id, file_name, size_bytes, note_id")
      .eq(column, id)
      .eq("organization_id", orgId)
      .is("deleted_at", null)
      .not("note_id", "is", null)
      .order("created_at"),
  ]);
  const notes = recordNotesProjection.safeParse(notesResult.data);
  const collaboration = collaborationItems.safeParse(collaborationResult.error ? null : collaborationResult.data);
  let files: Record<string, NoteFile[]> | null = null;
  if (!noteFiles.error) {
    files = {};
    for (const file of (noteFiles.data ?? []) as {
      id: string;
      file_name: string;
      size_bytes: number;
      note_id: string;
    }[])
      (files[file.note_id] ??= []).push({ id: file.id, name: file.file_name, size: file.size_bytes });
  }
  return {
    notes:
      !notesResult.error && notes.success
        ? { ...notes.data, collaboration: collaboration.success ? collaboration.data : null, files }
        : null,
    names: { ...labels.ids, ...Object.fromEntries(names) },
    timeline: ((timeline.data as TimelineEntry[] | null) ?? [])
      .slice(0, TIMELINE_LOADED_LIMIT)
      .map((entry) =>
        entry.kind === "stage" ? { ...entry, title: stageName(entry.title), body: stageName(entry.body) } : entry,
      ),
    activities: (
      (activities.data ?? []) as (Omit<RelatedActivity, "owner_name" | "can_change_status"> & {
        owner_id: string | null;
      })[]
    ).map(({ owner_id, ...a }) => ({
      ...a,
      owner_name: owner_id ? (names.get(owner_id) ?? null) : null,
      can_change_status: relatedActivityStatusAccess(ctx, owner_id, teamOwners),
    })),
    attachments: ((attachments.data ?? []) as (AttachmentRow & { owner_id: string | null })[]).map((a) => ({
      ...a,
      owner_name: a.owner_id ? (names.get(a.owner_id) ?? null) : null,
    })),
  };
}
