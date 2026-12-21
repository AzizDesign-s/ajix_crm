import "@/styles/optimus-platform.css";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { AppShell } from "@/components/layouts/app-shell";
import { Alert } from "@/components/ui/feedback";
import { workspaceNav } from "@/config/navigation";
import { getAccessSummary } from "@/lib/auth/session";
import { getWorkspace } from "@/lib/auth/workspace";
import { can, canWrite, hasModule } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/utils";

export default async function WorkspaceLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const ctx = await getWorkspace();
  const summary = (await getAccessSummary())!;
  const t = await getTranslations("nav");
  const tc = await getTranslations("common");
  const ts = await getTranslations("settings");
  const ta = await getTranslations("admin.subStatus");
  const supabase = await createClient();

  const nav = workspaceNav
    .map((g) => ({
      ...g,
      items: g.items.filter(
        (i) => (!i.module || hasModule(ctx, i.module)) && (!i.permission || can(ctx, i.permission)),
      ),
    }))
    .filter((g) => g.items.length > 0);

  const announcementsAt = new Date().toISOString();
  const [{ data: notifications }, { data: announcements }] = await Promise.all([
    supabase
      .from("notifications")
      .select("id, title, body, link, created_at, read_at")
      .eq("user_id", ctx.userId)
      .order("created_at", { ascending: false })
      .limit(15),
    supabase
      .from("platform_announcements")
      .select("id, title, body, kind")
      .eq("is_published", true)
      .lte("starts_at", announcementsAt)
      .or(
        `and(or(ends_at.is.null,ends_at.gt.${announcementsAt}),or(audience.eq.global,and(audience.eq.organization,organization_id.eq.${ctx.organization.id})))`,
      )
      .order("starts_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(1),
  ]);

  const quickCreate = [
    canWrite(ctx, "leads.create") && { key: "lead", label: t("leads"), href: "/app/leads/new" },
    canWrite(ctx, "contacts.create") && { key: "contact", label: t("contacts"), href: "/app/contacts/new" },
    canWrite(ctx, "companies.create") && { key: "company", label: t("companies"), href: "/app/companies/new" },
    canWrite(ctx, "deals.create") && { key: "deal", label: t("deals"), href: "/app/deals/new" },
    canWrite(ctx, "quotations.create") && { key: "quotation", label: t("quotations"), href: "/app/quotations/new" },
    canWrite(ctx, "activities.create") && { key: "activity", label: t("activities"), href: "/app/activities?new=1" },
  ].filter(Boolean) as { key: string; label: string; href: string }[];

  const sub = ctx.subscription;
  const banners: ReactNode[] = [];
  if (ctx.accessLevel === "read")
    banners.push(
      <Alert key="ro" tone="warning" className="rounded-none border-x-0 border-t-0">
        {tc("readOnlyMode")}
      </Alert>,
    );
  else if (sub?.status === "grace")
    banners.push(
      <Alert key="grace" tone="warning" className="rounded-none border-x-0 border-t-0">
        {ta("grace")} · {formatDate(sub.grace_ends_at, locale, ctx.organization.timezone)}
      </Alert>,
    );
  else if (sub?.status === "trialing" && sub.trial_ends_at)
    banners.push(
      <Alert key="trial" tone="info" className="rounded-none border-x-0 border-t-0">
        {ts("trialEnds")}: {formatDate(sub.trial_ends_at, locale, ctx.organization.timezone)}
      </Alert>,
    );
  const ann = announcements?.[0];
  if (ann)
    banners.push(
      <Alert
        key="ann"
        tone={ann.kind === "maintenance" ? "warning" : "info"}
        title={ann.title}
        className="rounded-none border-x-0 border-t-0"
      >
        {ann.body}
      </Alert>,
    );

  return (
    <div data-workspace-buttons>
      <AppShell
        portal="workspace"
        nav={nav}
        user={{
          name: summary.full_name ?? summary.email,
          email: summary.email,
          isPlatform: summary.platform?.status === "active",
          hasWorkspace: true,
        }}
        organizations={summary.organizations
          .filter((o) => o.membership_status === "active")
          .map((o) => ({ id: o.id, name: o.name, role: o.role_name }))}
        currentOrg={{ id: ctx.organization.id, name: ctx.organization.name }}
        notifications={notifications ?? []}
        quickCreate={quickCreate}
        banner={banners.length ? <div>{banners}</div> : undefined}
      >
        {children}
      </AppShell>
    </div>
  );
}
