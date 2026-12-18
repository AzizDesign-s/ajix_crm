import "server-only";
import { cache } from "react";
import type { Option } from "@/components/ui/select";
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
  const { data } = await supabase
    .from("organization_memberships")
    .select("user_id, status, team_id, organization_roles(name)")
    .eq("organization_id", orgId)
    .order("created_at");
  const ids = (data ?? []).map((m) => m.user_id);
  const { data: profiles } = ids.length
    ? await supabase.from("profiles").select("id, full_name, email").in("id", ids)
    : { data: [] };
  const byId = new Map((profiles ?? []).map((p) => [p.id, p]));
  return (data ?? []).map((m) => {
    const p = byId.get(m.user_id);
    const role = m.organization_roles as unknown as { name: string } | null;
    return {
      user_id: m.user_id,
      name: p?.full_name || p?.email || "—",
      email: p?.email ?? "",
      role_name: role?.name ?? "",
      team_id: m.team_id,
      status: m.status,
    };
  });
});

export async function memberOptions(orgId: string): Promise<Option[]> {
  return (await getMembers(orgId))
    .filter((m) => m.status === "active")
    .map((m) => ({ value: m.user_id, label: m.name }));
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

export const getPipelines = cache(async (orgId: string) => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("pipelines")
    .select(
      "id, name, is_default, sort_order, archived_at, pipeline_stages(id, name, name_ar, kind, probability, sort_order, color, required_fields)",
    )
    .eq("organization_id", orgId)
    .is("archived_at", null)
    .order("sort_order");
  return (data ?? []).map((p) => ({
    ...p,
    stages: [...((p.pipeline_stages as unknown as Stage[]) ?? [])].sort((a, b) => a.sort_order - b.sort_order),
  }));
});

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
  const { data } = await supabase
    .from("campaigns")
    .select("id, name, channel, status")
    .eq("organization_id", orgId)
    .order("created_at", { ascending: false });
  return data ?? [];
});

export const getProductCategories = cache(async (orgId: string) => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("product_categories")
    .select("id, name")
    .eq("organization_id", orgId)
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

export async function companyOptions(orgId: string): Promise<Option[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("companies")
    .select("id, name")
    .eq("organization_id", orgId)
    .is("deleted_at", null)
    .order("name")
    .limit(500);
  return (data ?? []).map((c) => ({ value: c.id, label: c.name }));
}

export async function contactOptions(orgId: string): Promise<Option[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("contacts")
    .select("id, full_name, email")
    .eq("organization_id", orgId)
    .is("deleted_at", null)
    .order("full_name")
    .limit(500);
  return (data ?? []).map((c) => ({ value: c.id, label: c.email ? `${c.full_name} · ${c.email}` : c.full_name }));
}

export function localizedName(row: { name: string; name_ar?: string | null }, locale: string) {
  return locale === "ar" && row.name_ar ? row.name_ar : row.name;
}
