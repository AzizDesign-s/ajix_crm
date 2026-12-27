import "server-only";
import { getTranslations } from "next-intl/server";
import { getMembers } from "@/features/crm/lookups";
import { can, fieldAccess, scopeOf, type WorkspaceContext } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import type { PanelPerson } from "./workspace-panel-model";

export type PanelPeople = { lead: PanelPerson[]; deal: PanelPerson[] };

/** People, teams and departments a panel can be narrowed to, within what this person already sees. */
export async function dashboardPanelPeople(ctx: WorkspaceContext): Promise<PanelPeople> {
  const scope = (entity: "lead" | "deal") => {
    const permission = `${entity}s.read` as const;
    return can(ctx, permission) && fieldAccess(ctx, entity, "owner_id") !== "hidden" ? scopeOf(ctx, permission) : null;
  };
  const scopes = { lead: scope("lead"), deal: scope("deal") };
  const wide = Object.values(scopes).includes("all");
  if (!wide && !Object.values(scopes).includes("team")) return { lead: [], deal: [] };
  const [t, members, db] = await Promise.all([
    getTranslations("dashboardPanels"),
    getMembers(ctx.organization.id),
    createClient(),
  ]);
  const units = (table: "teams" | "departments") =>
    db.from(table).select("id, name").eq("organization_id", ctx.organization.id).is("archived_at", null).order("name");
  const [teams, departments] = wide ? await Promise.all([units("teams"), units("departments")]) : [null, null];
  const active = members.filter((member) => member.status === "active");
  const mine = active.find((member) => member.user_id === ctx.userId)?.team_id;
  const owner = (list: typeof active) =>
    list.map((member) => ({ value: "owner:" + member.user_id, label: t("person", { name: member.name }) }));
  const all = [
    ...(teams?.data ?? []).map((unit) => ({ value: "team:" + unit.id, label: t("team", { name: unit.name }) })),
    ...(departments?.data ?? []).map((unit) => ({
      value: "department:" + unit.id,
      label: t("department", { name: unit.name }),
    })),
    ...owner(active),
  ];
  const team = owner(active.filter((member) => mine && member.team_id === mine));
  const choices = (value: string | null | undefined) => (value === "all" ? all : value === "team" ? team : []);
  return { lead: choices(scopes.lead), deal: choices(scopes.deal) };
}
