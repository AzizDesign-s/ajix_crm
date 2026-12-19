import { ArrowLeft } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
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
import { Link } from "@/i18n/navigation";
import { requirePlatform } from "@/lib/auth/platform";
import { first, type SearchParams } from "@/lib/list-params";
import { canPlatform } from "@/lib/permissions";

const base = "/admin/settings";
export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("platformSettings") };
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

  return (
    <>
      {current !== "overview" ? (
        <Link
          href={base}
          className="mb-3 inline-flex items-center gap-2 rounded-md text-sm font-medium text-primary hover:underline"
        >
          <ArrowLeft aria-hidden className="size-4 rtl:rotate-180" />
          {display.back}
        </Link>
      ) : null}
      <PageHeader
        title={current === "overview" ? c.title : (tab?.label ?? c.title)}
        description={current === "overview" ? c.intro : tab ? display.explain[tab.key] : undefined}
        actions={<SettingsWorkspaceSearch locale={locale} links={links} />}
      />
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
