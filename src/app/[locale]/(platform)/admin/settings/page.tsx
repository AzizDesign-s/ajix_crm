import { PageHeader } from "@/components/ui/page-header";
import { getTranslations } from "next-intl/server";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/feedback";
import SettingsAccessRoles from "@/features/platform/settings-access-roles";
import SettingsAccessUsers from "@/features/platform/settings-access-users";
import SettingsBranding from "@/features/platform/settings-branding";
import { SettingsConfigView } from "@/features/platform/settings-config-view";
import { settingsHubCopy } from "@/features/platform/settings-hub-copy";
import SettingsNotifications from "@/features/platform/settings-notifications";
import { SettingsAppearance, SettingsProfile } from "@/features/platform/settings-personal";
import { SettingsWorkspaceOverview } from "@/features/platform/settings-workspace";
import {
  settingsWorkspaceCopy,
  type SettingsWorkspaceGroup,
  type SettingsWorkspaceId,
  type SettingsWorkspaceLink,
} from "@/features/platform/settings-workspace-model";
import { SettingsWorkspaceSearch } from "@/features/platform/settings-workspace-search";
import { requirePlatform } from "@/lib/auth/platform";
import { first, type SearchParams } from "@/lib/list-params";
import { canPlatform } from "@/lib/permissions";

const base = "/admin/settings";
export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const t = await getTranslations("nav");
  const copy = settingsHubCopy((await params).locale);
  const tab = first((await searchParams).tab);
  const name = tab && Object.hasOwn(copy, tab) ? copy[tab as keyof typeof copy] : null;
  return { title: typeof name === "string" ? `${name} · ${t("platformSettings")}` : t("platformSettings") };
}
export default async function PlatformSettingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const access = await requirePlatform();
  const { locale } = await params;
  const c = settingsHubCopy(locale);
  const display = settingsWorkspaceCopy(locale);
  const manager = canPlatform(access, "settings.manage");
  const staffManager = canPlatform(access, "platform_users.manage");
  const entry = (key: SettingsWorkspaceId): SettingsWorkspaceLink => ({
    key,
    label: key === "overview" ? display.overview : c[key],
    href: key === "overview" ? base : base + "?tab=" + key,
    keywords: display.keywords[key],
  });
  const groups: SettingsWorkspaceGroup[] = [
    {
      key: "personal",
      label: display.personalTitle,
      links: (["profile", "appearance", "notifications"] as const).map(entry),
    },
    {
      key: "platform",
      label: display.platformTitle,
      links: manager ? (["general", "branding", "regional", "business", "advanced"] as const).map(entry) : [],
    },
    {
      key: "people",
      label: display.peopleTitle,
      links: (staffManager ? (["users", "roles", "security"] as const) : (["roles", "security"] as const)).map(entry),
    },
  ];
  const visibleGroups = groups.filter(({ links }) => links.length);
  const home = entry("overview");
  const links = [home, ...visibleGroups.flatMap((g) => g.links)];
  const current = first((await searchParams).tab) ?? "overview";
  const tab = links.find((item) => item.key === current);
  const group = visibleGroups.find(({ links }) => links.some(({ key }) => key === current));

  return (
    <>
      <PageHeader
        title={current === "overview" ? c.title : (tab?.label ?? c.title)}
        description={current === "overview" ? c.intro : tab ? display.explain[tab.key] : undefined}
        breadcrumbs={
          current === "overview"
            ? undefined
            : [
                { label: c.title, href: base },
                ...(group ? [{ label: group.label, href: base + "#settings-" + group.key }] : []),
                { label: tab?.label ?? c.noAccess },
              ]
        }
      />
      <div className="relative z-10 mb-5 min-w-0">
        <SettingsWorkspaceSearch locale={locale} links={links} />
      </div>
      <section className="min-w-0" aria-label={tab?.label ?? c.title}>
        {!tab ? (
          <Card>
            <EmptyState title={c.noAccess} body={c.noAccessBody} />
          </Card>
        ) : current === "overview" ? (
          <SettingsWorkspaceOverview locale={locale} groups={visibleGroups} />
        ) : current === "users" ? (
          <SettingsAccessUsers locale={locale} />
        ) : current === "roles" ? (
          <SettingsAccessRoles locale={locale} />
        ) : current === "branding" ? (
          <SettingsBranding locale={locale} />
        ) : current === "profile" ? (
          <SettingsProfile locale={locale} />
        ) : current === "appearance" ? (
          <SettingsAppearance locale={locale} />
        ) : current === "notifications" ? (
          <SettingsNotifications locale={locale} />
        ) : current === "general" ||
          current === "regional" ||
          current === "business" ||
          current === "advanced" ||
          current === "security" ? (
          <SettingsConfigView locale={locale} section={current} access={access} />
        ) : null}
      </section>
    </>
  );
}
