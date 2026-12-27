import { readWorkspaceSelectorChoices } from "@/lib/auth/workspace-selector-preference";
import { workspaceInviteShortcut } from "@/features/team/workspace-invite-shortcut-model";
import { productUpdatesCopy, productUpdatesSchema } from "@/features/support/workspace-product-updates-model";
import { Link } from "@/i18n/navigation";
import "@/styles/optimus-platform.css";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { AppShell } from "@/components/layouts/app-shell";
import { favoriteKey } from "@/components/layouts/workspace-favorites-model";
import { Alert } from "@/components/ui/feedback";
import { settingsSearchEntries } from "@/features/settings/settings-sections";
import { authorizedWorkspaceNavigation } from "@/config/navigation";
import { readWorkspaceNavigationBadges } from "@/features/shell/workspace-navigation-badges-read";
import { developmentSchemaReadiness } from "@/features/shell/development-schema-readiness";
import { developmentSchemaFingerprint } from "@/features/shell/development-schema-fingerprint";
import { readWorkspaceInboxDisplay } from "@/features/shell/workspace-inbox-display-read";
import { authorizeWorkspaceNotificationLinks } from "@/features/shell/workspace-notification-links";
import { WorkspaceSectionNav } from "@/features/shell/section-nav";
import { workspaceSections } from "@/features/shell/section-nav-model";
import { workspacePageActions } from "@/features/shell/page-actions-model";
import { getAccessSummary } from "@/lib/auth/session";
import { getWorkspace } from "@/lib/auth/workspace";
import { workspacePlatformDestination } from "@/lib/auth/workspace-selector";
import { canWrite } from "@/lib/permissions";
import { FormatPreferencesProvider } from "@/components/format-locale";
import { loadRequestFormats } from "@/lib/format-request";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/utils";
import { readOwnWorkspacePhoto } from "@/features/profile/workspace-photo-storage";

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
  const tc = await getTranslations("common");
  const ts = await getTranslations("settings");
  const ta = await getTranslations("admin.subStatus");
  const supabase = await createClient();

  const nav = authorizedWorkspaceNavigation(ctx);
  const organizationChoices = await readWorkspaceSelectorChoices(summary.organizations);

  // The badge counts the same notices the inbox shows, not only the latest few.
  const unreadNotices = async () => {
    const preference = await readWorkspaceInboxDisplay(ctx.organization.id);
    let query = supabase
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", ctx.userId)
      .eq("organization_id", ctx.organization.id)
      .is("read_at", null);
    if (preference.excludedTypes) query = query.not("type", "in", preference.excludedTypes);
    const { count, error } = await query;
    return error || count === null ? undefined : count;
  };
  const bell = async () => {
    const preference = await readWorkspaceInboxDisplay(ctx.organization.id);
    let query = supabase
      .from("notifications")
      .select("id, title, body, link, created_at, read_at")
      .eq("user_id", ctx.userId)
      .eq("organization_id", ctx.organization.id);
    if (preference.excludedTypes) query = query.not("type", "in", preference.excludedTypes);
    return query.order("created_at", { ascending: false }).order("id", { ascending: false }).limit(15);
  };
  const [{ data: notifications }, { data: announcements }, navigationBadges, unreadCount] = await Promise.all([
    bell(),
    supabase.rpc("workspace_product_updates", { p_org: ctx.organization.id, p_limit: 1 }),
    readWorkspaceNavigationBadges(ctx, nav),
    unreadNotices(),
  ]);

  const inviteHref = workspaceInviteShortcut(ctx, summary.aal);
  const inviteCopy = await getTranslations("workspaceEmployeeRecordSummary");
  const activityTypes = await getTranslations("activities.types");
  const pageActionCopy = await getTranslations("pageActions");
  const copy = await getTranslations();
  const quickCreate = [
    canWrite(ctx, "leads.create") && { key: "lead", label: copy("leads.new"), href: "/app/leads/new" },
    canWrite(ctx, "contacts.create") && { key: "contact", label: copy("contacts.new"), href: "/app/contacts/new" },
    canWrite(ctx, "companies.create") && { key: "company", label: copy("companies.new"), href: "/app/companies/new" },
    canWrite(ctx, "deals.create") && { key: "deal", label: copy("deals.new"), href: "/app/deals/new" },
    canWrite(ctx, "quotations.create") && {
      key: "quotation",
      label: copy("quotations.new"),
      href: "/app/quotations/new",
    },
    ...(canWrite(ctx, "activities.create")
      ? (["task", "call", "meeting", "follow_up"] as const).map((type) => ({
          key: "activity-" + type,
          label: activityTypes(type),
          href: "/app/activities?new=1&type=" + type,
        }))
      : []),
    inviteHref && { key: "invite", label: inviteCopy("inviteShortcut"), href: inviteHref },
  ].filter(Boolean) as { key: string; label: string; href: string }[];

  const sub = ctx.subscription;
  const banners: ReactNode[] = [];
  if (process.env.NODE_ENV === "development") {
    const copy = await getTranslations("developmentSchema");
    const fingerprint = await developmentSchemaFingerprint();
    const status = fingerprint
      ? await supabase.rpc("workspace_development_schema_matches", {
          p_org: ctx.organization.id,
          p_digest: fingerprint,
        })
      : null;
    const readiness = developmentSchemaReadiness(status?.data, status?.error?.code);
    if (readiness !== "ready") {
      banners.push(
        <Alert
          key="development-schema"
          tone="warning"
          title={copy(readiness)}
          className="rounded-none border-x-0 border-t-0"
        >
          {copy(readiness === "pending" ? "pendingBody" : readiness === "mismatch" ? "mismatchBody" : "unknownBody")}
        </Alert>,
      );
    }
  }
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
  const parsedUpdates = productUpdatesSchema.safeParse(announcements);
  const ann = parsedUpdates.success ? parsedUpdates.data[0] : undefined;
  if (ann)
    banners.push(
      <Alert
        key="ann"
        tone={ann.kind === "maintenance" ? "warning" : "info"}
        title={ann.title}
        className="rounded-none border-x-0 border-t-0"
      >
        <div dir="auto" className="break-words whitespace-pre-wrap">
          {ann.body}
        </div>
        <Link href="/app/help/updates" className="underline underline-offset-2">
          {productUpdatesCopy(locale).title}
        </Link>
      </Alert>,
    );

  const formats = await loadRequestFormats(ctx.settings);
  return (
    <FormatPreferencesProvider value={formats}>
      <div data-workspace-buttons>
        <AppShell
          portal="workspace"
          nav={nav}
          navigationBadges={navigationBadges}
          workspaceFavoriteScope={favoriteKey(ctx.userId, ctx.organization.id)}
          user={{
            name: summary.full_name ?? summary.email,
            email: summary.email,
            platformHref: workspacePlatformDestination(summary),
            hasWorkspace: true,
            avatarUrl: await readOwnWorkspacePhoto(),
          }}
          organizations={organizationChoices}
          currentOrg={{
            id: ctx.organization.id,
            name: ctx.organization.name,
            logoUrl: organizationChoices.find((o) => o.id === ctx.organization.id)?.logoUrl,
          }}
          notifications={await authorizeWorkspaceNotificationLinks(ctx, notifications ?? [])}
          unreadCount={unreadCount}
          quickCreate={quickCreate}
          pageActions={workspacePageActions(ctx).map(({ area, key, href }) => ({
            area,
            href,
            label: pageActionCopy(key),
          }))}
          settingsEntries={settingsSearchEntries(ctx)}
          banner={banners.length ? <div>{banners}</div> : undefined}
        >
          <WorkspaceSectionNav
            sections={workspaceSections(ctx, summary.aal === "aal2", (key) => copy(key as "nav.leads"))}
          />
          {children}
        </AppShell>
      </div>
    </FormatPreferencesProvider>
  );
}
