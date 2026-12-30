import "server-only";
import { getTranslations } from "next-intl/server";
import { cache } from "react";
import type { Option } from "@/components/ui/select";
import { canActOnRecord, type WorkspaceContext } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

export type Member = {
  user_id: string;
  name: string;
  email: string;
  role_name: string;
  team_id: string | null;
  status: string;
};

export const getMembers = cache(async (orgId: string): Promise<Member[]> => {
  const supabase = await createClient();
  const { data } = await supabase.rpc("workspace_member_directory", { p_org: orgId });
  return (data as Member[] | null) ?? [];
});

export async function memberOptions(orgId: string): Promise<Option[]> {
  return (await getMembers(orgId))
    .filter((m) => m.status === "active")
    .map((m) => ({ value: m.user_id, label: m.name }));
}

/** People this role may make the owner. The database refuses anyone else, so they are not offered. */
export async function assignableOptions(
  ctx: Pick<WorkspaceContext, "organization" | "permissions" | "role" | "userId">,
  permission: string,
): Promise<Option[]> {
  const members = await getMembers(ctx.organization.id);
  const team = members.find((m) => m.user_id === ctx.userId)?.team_id;
  return members
    .filter(
      (m) => m.status === "active" && canActOnRecord(ctx, permission, m.user_id, Boolean(team) && m.team_id === team),
    )
    .map((m) => ({ value: m.user_id, label: m.name }));
}

/** Owner choices for a new activity: the signed-in person comes first, so it is the default. */
export async function activityOwnerOptions(ctx: WorkspaceContext): Promise<Option[]> {
  const options = await assignableOptions(ctx, "activities.create");
  return options.sort((a, b) => Number(b.value === ctx.userId) - Number(a.value === ctx.userId));
}

/** Colleagues this person may add to a meeting: the database asks for access to both their calendar and activities. */
export async function meetingPeopleOptions(ctx: WorkspaceContext): Promise<Option[]> {
  const [calendar, activities] = await Promise.all([
    assignableOptions(ctx, "calendar.read"),
    assignableOptions(ctx, "activities.read"),
  ]);
  const allowed = new Set(activities.map((person) => person.value));
  return calendar.filter((person) => person.value !== ctx.userId && allowed.has(person.value));
}

export async function memberNameMap(orgId: string) {
  return new Map((await getMembers(orgId)).map((m) => [m.user_id, m.name]));
}

export const getLeadStatuses = cache(async (orgId: string) => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("lead_statuses")
    .select("id, key, name, name_ar, category, color, sort_order, is_default, is_active, is_system")
    .eq("organization_id", orgId)
    .order("sort_order");
  return data ?? [];
});

export const getLeadSources = cache(async (orgId: string) => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("lead_sources")
    .select("id, key, name, name_ar, is_active, sort_order")
    .eq("organization_id", orgId)
    .order("sort_order");
  return data ?? [];
});

/** Every pipeline, including archived ones: for names, history, reports and settings. */
export const getAllPipelines = cache(async (orgId: string) => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("pipelines")
    .select(
      "id, name, is_default, sort_order, archived_at, pipeline_stages(id, name, name_ar, kind, probability, sort_order, color, required_fields)",
    )
    .eq("organization_id", orgId)
    .order("sort_order");
  return (data ?? []).map((p) => ({
    ...p,
    stages: [...((p.pipeline_stages as unknown as Stage[]) ?? [])].sort((a, b) => a.sort_order - b.sort_order),
  }));
});

/** Pipelines that can receive new or open deals. */
export async function getPipelines(orgId: string) {
  return (await getAllPipelines(orgId)).filter((p) => !p.archived_at);
}

export type Stage = {
  id: string;
  name: string;
  name_ar: string | null;
  kind: "open" | "won" | "lost";
  probability: number;
  sort_order: number;
  color: string;
  required_fields: string[];
};

export const getCampaigns = cache(async (orgId: string) => {
  const supabase = await createClient();
  const [{ data }, hidden] = await Promise.all([
    supabase
      .from("campaigns")
      .select("id, name, channel, status")
      .eq("organization_id", orgId)
      .order("created_at", { ascending: false }),
    supabase.rpc("workspace_archived_campaigns", { p_org: orgId }),
  ]);
  const archived = new Set<string>(!hidden.error && Array.isArray(hidden.data) ? (hidden.data as string[]) : []);
  return (data ?? []).map((campaign) => ({ ...campaign, archived: archived.has(campaign.id) }));
});

export const getProductCategories = cache(async (orgId: string) => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("product_categories")
    .select("id, name")
    .eq("organization_id", orgId)
    .is("archived_at", null)
    .order("name");
  return data ?? [];
});

export type CustomFieldDef = {
  id: string;
  entity: string;
  key: string;
  label: string;
  label_ar: string | null;
  field_type: string;
  options: string[];
  is_required: boolean;
};

export const getCustomFields = cache(async (orgId: string, entity: string): Promise<CustomFieldDef[]> => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("custom_field_definitions")
    .select("id, entity, key, label, label_ar, field_type, options, is_required")
    .eq("organization_id", orgId)
    .eq("entity", entity)
    .eq("is_active", true)
    .order("sort_order");
  return (data ?? []) as CustomFieldDef[];
});

export const getTags = cache(async (orgId: string) => {
  const supabase = await createClient();
  const { data } = await supabase.from("tags").select("id, name, color").eq("organization_id", orgId).order("name");
  return data ?? [];
});

export async function companyOptions(orgId: string, currentId?: string | null, historical = true): Promise<Option[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("companies")
    .select("id, name")
    .eq("organization_id", orgId)
    .is("deleted_at", null)
    .is("archived_at", null)
    .order("name")
    .limit(500);
  const options = (data ?? []).map((c) => ({ value: c.id, label: c.name }));
  if (currentId && !options.some((o) => o.value === currentId)) {
    const t = await getTranslations("companyArchive");
    let query = supabase
      .from("companies")
      .select("id,name,archived_at")
      .eq("organization_id", orgId)
      .eq("id", currentId)
      .is("deleted_at", null);
    if (!historical) query = query.is("archived_at", null);
    const { data: current } = await query.maybeSingle();
    if (current || historical)
      options.unshift({
        value: currentId,
        label: current
          ? current.archived_at
            ? t("linkedArchived", { name: current.name })
            : current.name
          : t("linkedUnavailable"),
      });
  }
  return options;
}

export async function contactOptions(
  orgId: string,
  currentId?: string | null,
  historical = true,
): Promise<(Option & { company_id: string | null })[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("contacts")
    .select("id, full_name, email, company_id")
    .eq("organization_id", orgId)
    .is("deleted_at", null)
    .is("archived_at", null)
    .order("full_name")
    .limit(500);
  const options = (data ?? []).map((c) => ({
    value: c.id,
    label: c.email ? `${c.full_name} · ${c.email}` : c.full_name,
    company_id: c.company_id as string | null,
  }));
  if (currentId && !options.some((option) => option.value === currentId)) {
    const t = await getTranslations("contactArchive");
    let query = supabase
      .from("contacts")
      .select("id, full_name, archived_at, company_id")
      .eq("organization_id", orgId)
      .eq("id", currentId)
      .is("deleted_at", null);
    if (!historical) query = query.is("archived_at", null);
    const { data: current } = await query.maybeSingle();
    if (current || historical)
      options.unshift({
        value: currentId,
        label: current
          ? current.archived_at
            ? t("linkedArchived", { name: current.full_name })
            : current.full_name
          : t("linkedUnavailable"),
        company_id: (current?.company_id as string | null | undefined) ?? null,
      });
  }
  return options;
}

export function localizedName(row: { name: string; name_ar?: string | null }, locale: string) {
  return locale === "ar" && row.name_ar ? row.name_ar : row.name;
}
