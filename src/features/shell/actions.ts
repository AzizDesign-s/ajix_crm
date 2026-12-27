"use server";

import { helpSearchRows } from "@/features/support/workspace-help-search-model";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { ORG_COOKIE } from "@/config/site";
import { getAccessSummary } from "@/lib/auth/session";
import { getWorkspace, hasWorkspaceAccess, loadWorkspaceContext, resolveWorkspace } from "@/lib/auth/workspace";
import type { ActionResult } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";
import { availableDocumentKinds, documentKind, documentParentFilter } from "@/features/records/workspace-documents";
import { documentSearchPattern } from "@/features/records/workspace-document-search";

export async function setActiveOrganization(organizationId: string): Promise<ActionResult<undefined>> {
  const t = await getTranslations("auth");
  const denied = { ok: false, error: t("suspendedBody"), code: "workspace_unavailable" } as const;
  const id = z.string().uuid().safeParse(organizationId);
  if (!id.success) return denied;

  try {
    const summary = await getAccessSummary();
    if (
      !summary?.organizations.some(
        (o) => o.id === id.data && o.membership_status === "active" && hasWorkspaceAccess(o.access_level),
      )
    )
      return denied;

    // The active membership summary is only a hint: revalidate against the
    // same context RPC used to open a workspace before changing the cookie.
    const raw = await loadWorkspaceContext(id.data);
    if (!raw || !hasWorkspaceAccess(raw.access_level)) return denied;

    try {
      await (await createClient()).rpc("workspace_selector_preference", { p_operation: "visit", p_org: id.data });
    } catch {
      /* Older database still supports the existing session switch. */
    }
    const store = await cookies();
    store.set(ORG_COOKIE, id.data, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
    });
    return { ok: true, data: undefined };
  } catch {
    return denied;
  }
}

export async function setDefaultWorkspace(organizationId: string | null): Promise<ActionResult<undefined>> {
  const t = await getTranslations("workspaceSelectorPreferences");
  const denied = { ok: false, error: t("saveFailed"), code: "workspace_unavailable" } as const;
  try {
    const summary = await getAccessSummary();
    if (!summary) return denied;
    if (organizationId !== null) {
      const id = z.uuid().safeParse(organizationId);
      if (
        !id.success ||
        !summary.organizations.some(
          (o) => o.id === id.data && o.membership_status === "active" && hasWorkspaceAccess(o.access_level),
        )
      )
        return denied;
      const raw = await loadWorkspaceContext(id.data);
      if (!raw || !hasWorkspaceAccess(raw.access_level)) return denied;
    }
    const result = await (
      await createClient()
    ).rpc("workspace_selector_preference", { p_operation: "default", p_org: organizationId });
    if (result.error) return denied;
    return { ok: true, data: undefined };
  } catch {
    return denied;
  }
}
export async function signOut(): Promise<ActionResult<undefined>> {
  const t = await getTranslations("common");
  const failure = { ok: false, error: t("signOutFailed"), code: "signout_failed" } as const;
  try {
    const { auth } = await createClient();
    const result = await auth.signOut({ scope: "local" });
    if (result.error) return failure;
    const current = await auth.getSession();
    if (current.error || current.data.session !== null) return failure;
    const store = await cookies();
    store.delete(ORG_COOKIE);
    return { ok: true, data: undefined };
  } catch {
    return failure;
  }
}

export async function markNotificationsRead(
  ids?: string[],
  expectedOrganizationId?: string,
): Promise<ActionResult<undefined>> {
  const t = await getTranslations("workspaceNotifications");
  const failure = { ok: false, error: t("markFailed"), code: "notification_update_failed" } as const;
  const parsed = z.array(z.uuid()).min(1).max(100).optional().safeParse(ids);
  if (!parsed.success) return failure;
  try {
    const workspace = await resolveWorkspace();
    if (!workspace.ok) return failure;
    const { ctx } = workspace;
    if (expectedOrganizationId !== undefined && expectedOrganizationId !== ctx.organization.id) return failure;
    const db = await createClient();
    let query = db
      .from("notifications")
      .update({ read_at: new Date().toISOString() })
      .eq("organization_id", ctx.organization.id)
      .eq("user_id", ctx.userId)
      .is("read_at", null);
    if (parsed.data) query = query.in("id", parsed.data);
    const { error } = await query;
    if (error) return failure;
    revalidatePath("/[locale]/app", "layout");
    return { ok: true, data: undefined };
  } catch {
    return failure;
  }
}

export type SearchResults = Record<
  | "leads"
  | "contacts"
  | "companies"
  | "deals"
  | "quotations"
  | "products"
  | "tasks"
  | "activities"
  | "employees"
  | "documents"
  | "helpArticles",
  { id: string; label: string; sublabel: string | null }[]
>;

const activitySearchRows = z.array(
  z.object({
    id: z.uuid(),
    label: z.string(),
    type: z.enum(["call", "meeting", "follow_up", "reminder", "email", "whatsapp"]),
  }),
);

/** The database returns the stored status; people see its name in their language. */
function named(rows: SearchResults["deals"] | undefined, known: string[], label: (status: string) => string) {
  return (rows ?? []).map((row) => ({
    ...row,
    sublabel: row.sublabel && known.includes(row.sublabel) ? label(row.sublabel) : row.sublabel,
  }));
}

export async function globalSearch(query: string, locale = "en"): Promise<SearchResults | null> {
  if (typeof query !== "string") return null;
  const q = Array.from(query.trim()).slice(0, 80).join("");
  if (q.length < 2) return null;
  const ctx = await getWorkspace();
  const supabase = await createClient();
  const kinds = availableDocumentKinds(ctx);
  const docs = kinds.length
    ? supabase
        .from("attachments")
        .select("id,file_name,lead_id,contact_id,company_id,deal_id,quotation_id,product_id")
        .eq("organization_id", ctx.organization.id)
        .is("deleted_at", null)
        .or(documentParentFilter(kinds))
        .ilike("file_name", documentSearchPattern(q))
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(5)
    : Promise.resolve({ data: [], error: null });
  const messages = locale === "ar" ? "ar" : "en";
  const [records, files, help, others, types, statuses, dealCopy] = await Promise.all([
    supabase.rpc("global_search", { p_org: ctx.organization.id, p_query: q }),
    docs,
    supabase.rpc("search_workspace_published_help", {
      p_org: ctx.organization.id,
      p_locale: locale === "ar" ? "ar" : "en",
      p_query: q,
    }),
    supabase.rpc("workspace_activity_search", { p_org: ctx.organization.id, p_query: q }),
    getTranslations({ locale: messages, namespace: "activities.types" }),
    getTranslations({ locale: messages, namespace: "activities.statuses" }),
    getTranslations({ locale: messages, namespace: "deals" }),
  ]);
  const found = activitySearchRows.safeParse(others.error ? null : others.data);
  const activities = found.success
    ? found.data.map(({ id, label, type }) => ({ id, label, sublabel: types(type) }))
    : [];
  const articles = helpSearchRows.safeParse(help.error ? null : help.data);
  const helpArticles = articles.success ? articles.data : [];
  if ((records.error || !records.data) && !helpArticles.length && !activities.length) return null;
  const documents = (files.error ? [] : (files.data ?? []))
    .filter((row) => {
      const kind = documentKind(row);
      return kind !== null && kinds.includes(kind);
    })
    .map((row) => ({ id: row.id, label: row.file_name, sublabel: null }));
  const matched = (records.error ? {} : records.data) as Partial<SearchResults>;
  return {
    leads: [],
    contacts: [],
    companies: [],
    quotations: [],
    products: [],
    employees: [],
    ...matched,
    deals: named(matched.deals, ["open", "won", "lost"], (status) => dealCopy(status as "open")),
    tasks: named(matched.tasks, ["open", "in_progress", "completed", "cancelled"], (status) =>
      statuses(status as "open"),
    ),
    activities,
    documents,
    helpArticles,
  } as SearchResults;
}

const bookmarkKind = z.enum(["lead", "contact", "company", "deal", "quotation", "product", "activity"]);
const bookmarkEntry = z.strictObject({ kind: bookmarkKind, id: z.uuid(), label: z.string().min(1).max(200) });
const suggestionList = z
  .array(
    bookmarkEntry.extend({
      reason: z.enum(["overdue", "close_passed", "closing_soon", "not_contacted"]),
    }),
  )
  .max(6);
export type WorkspaceSuggestion = z.infer<typeof suggestionList>[number];
const bookmarkList = z.strictObject({
  recent: z.array(bookmarkEntry).max(10),
  favorites: z.array(bookmarkEntry).max(10),
});
export type WorkspaceBookmarkList = z.infer<typeof bookmarkList>;
export type WorkspaceBookmarkSnapshot = WorkspaceBookmarkList & {
  workspaceId: string;
  suggested: WorkspaceSuggestion[];
};
export async function loadWorkspaceBookmarks(): Promise<WorkspaceBookmarkSnapshot | null> {
  const resolved = await resolveWorkspace();
  if (!resolved.ok) return null;
  const org = resolved.ctx.organization.id;
  const db = await createClient();
  const [{ data, error }, ideas] = await Promise.all([
    db.rpc("workspace_record_bookmarks", { p_org: org, p_operation: "list" }),
    db.rpc("workspace_search_suggestions", { p_org: org }),
  ]);
  const parsed = bookmarkList.safeParse(error ? null : data);
  const suggested = suggestionList.safeParse(ideas.error ? [] : ideas.data);
  return parsed.success
    ? { ...parsed.data, suggested: suggested.success ? suggested.data : [], workspaceId: org }
    : null;
}
export async function clearWorkspaceRecentRecords(expectedWorkspaceId: string): Promise<ActionResult<boolean>> {
  const t = await getTranslations("common");
  const fail = { ok: false, error: t("unknownError"), code: "unknown" } as const;
  const id = z.uuid().safeParse(expectedWorkspaceId);
  if (!id.success) return fail;
  const resolved = await resolveWorkspace();
  if (!resolved.ok || resolved.ctx.organization.id !== id.data) return fail;
  const { data, error } = await (await createClient()).rpc("workspace_clear_recent_records", { p_org: id.data });
  return error || data !== true ? fail : { ok: true, data: true };
}
export async function recordRecentlyViewed(entityType: string, entityId: string) {
  const type = bookmarkKind.safeParse(entityType);
  const id = z.uuid().safeParse(entityId);
  if (!type.success || !id.success) return;
  const ctx = await getWorkspace();
  await (
    await createClient()
  ).rpc("workspace_record_bookmarks", {
    p_org: ctx.organization.id,
    p_operation: "recent",
    p_kind: type.data,
    p_id: id.data,
  });
}
export async function workspaceFavoriteStatus(entityType: string, entityId: string) {
  const type = bookmarkKind.safeParse(entityType);
  const id = z.uuid().safeParse(entityId);
  if (!type.success || !id.success) return null;
  const ctx = await getWorkspace();
  const { data, error } = await (
    await createClient()
  ).rpc("workspace_record_bookmarks", {
    p_org: ctx.organization.id,
    p_operation: "status",
    p_kind: type.data,
    p_id: id.data,
  });
  return error || typeof data !== "boolean" ? null : data;
}
export async function toggleFavorite(entityType: string, entityId: string): Promise<ActionResult<boolean>> {
  const t = await getTranslations("common");
  const fail = { ok: false, error: t("unknownError"), code: "unknown" } as const;
  const type = bookmarkKind.safeParse(entityType);
  const id = z.uuid().safeParse(entityId);
  if (!type.success || !id.success) return fail;
  const resolved = await resolveWorkspace();
  if (!resolved.ok) return fail;
  const { data, error } = await (
    await createClient()
  ).rpc("workspace_record_bookmarks", {
    p_org: resolved.ctx.organization.id,
    p_operation: "toggle",
    p_kind: type.data,
    p_id: id.data,
  });
  return error || typeof data !== "boolean" ? fail : { ok: true, data };
}
