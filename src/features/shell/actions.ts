"use server";

import { cookies } from "next/headers";
import { z } from "zod";
import { ORG_COOKIE } from "@/config/site";
import { ActionError, runAction, unwrap } from "@/lib/actions";
import { getAccessSummary } from "@/lib/auth/session";
import { getWorkspace } from "@/lib/auth/workspace";
import { createClient } from "@/lib/supabase/server";

export async function setActiveOrganization(organizationId: string) {
  return runAction(async () => {
    const id = z.string().uuid().parse(organizationId);
    const summary = await getAccessSummary();
    if (!summary?.organizations.some((o) => o.id === id && o.membership_status === "active")) {
      throw new ActionError("You are not a member of that organization.", "forbidden");
    }
    const store = await cookies();
    store.set(ORG_COOKIE, id, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
    });
    return undefined;
  });
}

export async function signOut(scope: "local" | "global" = "local") {
  const supabase = await createClient();
  await supabase.auth.signOut({ scope });
  const store = await cookies();
  store.delete(ORG_COOKIE);
}

export async function markNotificationsRead(ids?: string[]) {
  return runAction(async () => {
    const supabase = await createClient();
    let query = supabase.from("notifications").update({ read_at: new Date().toISOString() }).is("read_at", null);
    if (ids?.length) query = query.in("id", z.array(z.string().uuid()).max(100).parse(ids));
    unwrap(await query);
    return undefined;
  });
}

export type SearchResults = Record<
  "leads" | "contacts" | "companies" | "deals" | "quotations",
  { id: string; label: string; sublabel: string | null }[]
>;

export async function globalSearch(query: string): Promise<SearchResults | null> {
  const q = query.trim().slice(0, 80);
  if (q.length < 2) return null;
  const ctx = await getWorkspace();
  const supabase = await createClient();
  const { data } = await supabase.rpc("global_search", { p_org: ctx.organization.id, p_query: q });
  return (data as SearchResults | null) ?? null;
}

export async function recordRecentlyViewed(entityType: string, entityId: string, label: string) {
  const ctx = await getWorkspace();
  const supabase = await createClient();
  await supabase.from("recently_viewed").upsert(
    {
      organization_id: ctx.organization.id,
      user_id: ctx.userId,
      entity_type: entityType,
      entity_id: entityId,
      label: label.slice(0, 200),
      viewed_at: new Date().toISOString(),
    },
    { onConflict: "user_id,entity_type,entity_id" },
  );
}

export async function toggleFavorite(entityType: string, entityId: string) {
  return runAction(async () => {
    const ctx = await getWorkspace();
    const supabase = await createClient();
    const type = z.enum(["lead", "contact", "company", "deal", "quotation"]).parse(entityType);
    const id = z.string().uuid().parse(entityId);
    const { data } = await supabase
      .from("favorites")
      .select("entity_id")
      .eq("user_id", ctx.userId)
      .eq("entity_type", type)
      .eq("entity_id", id)
      .maybeSingle();
    if (data)
      unwrap(
        await supabase.from("favorites").delete().eq("user_id", ctx.userId).eq("entity_type", type).eq("entity_id", id),
      );
    else
      unwrap(
        await supabase
          .from("favorites")
          .insert({ organization_id: ctx.organization.id, user_id: ctx.userId, entity_type: type, entity_id: id }),
      );
    return !data;
  });
}
