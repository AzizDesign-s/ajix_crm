"use client";

import {
  Bell,
  Building2,
  Check,
  ChevronLeft,
  ChevronsUpDown,
  CircleHelp,
  Languages,
  LogOut,
  Menu,
  Maximize,
  Minimize,
  Monitor,
  Moon,
  Plus,
  Search,
  Shield,
  Sun,
  UserRound,
  Zap,
  WifiOff,
  Keyboard,
  SlidersHorizontal,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import Image from "next/image";
import * as m from "motion/react-m";
import { useLocale, useTranslations } from "next-intl";
import { useTheme } from "@/components/theme-runtime";
import { requestUnsavedNavigation } from "@/components/forms/unsaved-navigation-request";
import { useRouter } from "next/navigation";
import { NavigationProgress } from "./navigation-progress";
import { navigateToDocumentLocale } from "@/i18n/document-locale";
import { useId, useEffect, useState, useSyncExternalStore, useTransition, type ReactNode } from "react";
import { toast } from "sonner";
import type { NavGroup } from "@/config/navigation";
import { WORKSPACE_ENTRY } from "@/features/profile/workspace-landing-model";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { DropdownMenu, Popover, Sheet, Tooltip } from "@/components/ui/overlay";
import { markPlatformInboxRead } from "@/features/platform/notification-preferences-actions";
import { markNotificationsRead, setActiveOrganization, signOut } from "@/features/shell/actions";
import { Link, usePathname } from "@/i18n/navigation";
import { RelativeTime } from "@/components/shared/relative-time";
import { cn } from "@/lib/utils";
import { useUiStore } from "@/stores/ui";
import { FloatingGuide, GuideProvider, useGuide } from "@/features/guide/guide";
import { useHydrated } from "@/hooks/use-hydrated";
import { CommandPalette, type QuickCreateItem } from "./command-palette";
import { platformSearchCopy } from "@/features/platform/platform-record-search";
import { WorkspaceFavoritePicker, useNavigationOrder, useWorkspaceFavorites } from "./workspace-favorites";
import { WorkspaceSidebarRecents } from "./workspace-sidebar-recents";
import { groupFavorites } from "./workspace-favorites-model";
import { NavIcon } from "./nav-icon";
import { pageActionsFor, type PageAction } from "@/features/shell/page-actions-model";
import { PoweredByBrand } from "./powered-by-brand";
import { PlatformStatus } from "./platform-status";
import dashboardShell from "./dashboard-shell.module.css";
import { normalizeSidebarWidth } from "./sidebar-width-model";
import type { SearchPage } from "@/features/shell/search-pages-model";
import type { SettingsSearchEntry } from "@/features/settings/settings-sections";
import { clearDrafts } from "@/components/forms/record-draft";
import { filterNavigation } from "./navigation-filter";
import { WorkspaceNavigationGroup } from "./workspace-navigation-group";
import { workspaceParentRoute } from "./workspace-shell-controls-model";
import { notificationText } from "@/features/shell/notification-title";
import { navigationBadgeText, type NavigationBadges } from "@/features/shell/workspace-navigation-badges-model";

export type ShellNotification = {
  id: string;
  title: string;
  body: string | null;
  link: string | null;
  created_at: string;
  read_at: string | null;
};

export type ShellProps = {
  portal: "workspace" | "platform";
  nav: NavGroup[];
  workspaceFavoriteScope?: string;
  navigationBadges?: NavigationBadges;
  user: { name: string; email: string; platformHref?: string; hasWorkspace: boolean; avatarUrl?: string | null };
  organizations?: {
    id: string;
    name: string;
    role: string;
    access: "read" | "write";
    logoUrl?: string | null;
    isDefault?: boolean;
    isRecent?: boolean;
  }[];
  currentOrg?: { id: string; name: string; logoUrl?: string | null };
  platformBranding?: { logo: string | null; name: string };
  superAdminDashboardChrome?: boolean;
  notifications: ShellNotification[];
  /** All unread notices; when missing, the loaded preview is counted. */
  unreadCount?: number;
  pageActions?: PageAction[];
  searchPages?: SearchPage[];
  quickCreate: QuickCreateItem[];
  settingsEntries?: SettingsSearchEntry[];
  banner?: ReactNode;
  /** The module's own pages, docked under the top bar. */
  sectionNav?: ReactNode;
  children: ReactNode;
};

function NavList({
  nav: availableNav,
  collapsed,
  onNavigate,
  workspaceFavoriteScope,
  navigationBadges,
  workspace,
}: {
  nav: NavGroup[];
  collapsed: boolean;
  onNavigate?: () => void;
  workspaceFavoriteScope?: string;
  navigationBadges?: NavigationBadges;
  workspace: boolean;
}) {
  const t = useTranslations("nav");
  const locale = useLocale();
  const pathname = usePathname();
  const order = useNavigationOrder(workspaceFavoriteScope, availableNav);
  const nav = order.nav;
  const favorites = useWorkspaceFavorites(workspaceFavoriteScope, nav);
  const pill = useId();
  const [filter, setFilter] = useState("");
  const filtering = workspace && !collapsed && Boolean(filter.trim());
  const grouped = groupFavorites(nav, favorites.items);
  const navigation = filtering ? filterNavigation(nav, filter, (item) => t(item.labelKey)) : grouped;
  const isActive = (href: string) => {
    if (href === "/app" || href === "/admin") return pathname === href;
    if (href === "/app/deals" && pathname.startsWith("/app/deals/board")) return false;
    return pathname === href || pathname.startsWith(`${href}/`);
  };
  const activeHref = nav
    .flatMap((group) => group.items)
    .reduce<string | undefined>((best, item) => {
      return isActive(item.href) && (!best || item.href.length > best.length) ? item.href : best;
    }, undefined);
  return (
    <m.nav layoutScroll aria-label={t("mainMenu")} data-collapsed={collapsed} className={dashboardShell.navigation}>
      {workspace && !collapsed ? (
        <Input
          type="search"
          value={filter}
          maxLength={60}
          placeholder={t("findPage")}
          aria-label={t("findPage")}
          onChange={(event) => setFilter(event.target.value)}
        />
      ) : null}
      {filtering && !navigation.length ? (
        <p role="status" className="px-2 text-13">
          {t("noPages")}
        </p>
      ) : null}
      {workspaceFavoriteScope && nav.length && !filtering ? (
        <WorkspaceFavoritePicker
          key={workspaceFavoriteScope}
          nav={nav}
          collapsed={collapsed}
          {...favorites}
          saveSections={order.save}
        />
      ) : null}
      {workspace && !collapsed && !filtering ? <WorkspaceSidebarRecents onNavigate={onNavigate} /> : null}
      {navigation.map((group) => {
        const label = group.key === "__favorites" ? (locale === "ar" ? "المفضلة" : "Favorites") : t(group.labelKey);
        const activeGroup = group.items.some((item) => item.href === activeHref);
        const items = (
          <ul>
            {group.items.map((item) => {
              const active = item.href === activeHref;
              const badge = workspace ? navigationBadges?.[item.key as keyof NavigationBadges] : undefined;
              const badgeLabel = badge ? t(badge.label, { count: badge.count }) : undefined;
              const link = (
                <Link
                  href={item.href}
                  onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
                  className={dashboardShell.navigationLink}
                >
                  {active ? (
                    <m.span
                      aria-hidden="true"
                      layoutId={pill}
                      className={dashboardShell.activePill}
                      transition={{ type: "spring", stiffness: 420, damping: 36 }}
                    />
                  ) : null}
                  <NavIcon name={item.icon} className="relative size-4 shrink-0" />
                  {collapsed ? (
                    <span className="sr-only">{t(item.labelKey)}</span>
                  ) : (
                    <span className="min-w-0 truncate">{t(item.labelKey)}</span>
                  )}
                  {badge ? (
                    <span
                      aria-hidden="true"
                      data-nav-badge={item.key}
                      className={cn(dashboardShell.navigationBadge, collapsed ? "absolute end-0 top-0" : "ms-auto")}
                    >
                      {navigationBadgeText(badge, locale)}
                    </span>
                  ) : null}
                  {badgeLabel ? <span className="sr-only">{` (${badgeLabel})`}</span> : null}
                </Link>
              );
              return (
                <li key={item.key}>
                  {collapsed ? (
                    <Tooltip
                      content={badgeLabel ? t(item.labelKey) + " (" + badgeLabel + ")" : t(item.labelKey)}
                      side={locale === "ar" ? "left" : "right"}
                    >
                      {link}
                    </Tooltip>
                  ) : (
                    link
                  )}
                </li>
              );
            })}
          </ul>
        );
        return workspace && !filtering ? (
          <WorkspaceNavigationGroup
            key={group.key}
            label={label}
            pathname={pathname}
            active={activeGroup}
            rail={collapsed}
          >
            {items}
          </WorkspaceNavigationGroup>
        ) : (
          <div key={group.key}>
            {!collapsed ? <p className={dashboardShell.navigationGroupHeading}>{label}</p> : null}
            {items}
          </div>
        );
      })}
    </m.nav>
  );
}

function subscribeOnline(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

function ThemeSwitcher() {
  const t = useTranslations("nav");
  const { resolvedTheme, setTheme } = useTheme();
  const mounted = useHydrated();
  const Icon = !mounted ? Monitor : resolvedTheme === "dark" ? Moon : Sun;
  return (
    <DropdownMenu
      trigger={
        <Button variant="ghost" size="icon" aria-label={t("theme")} title={t("theme")}>
          <span key={resolvedTheme} className={dashboardShell.toolIcon}>
            <Icon className="size-4" aria-hidden="true" />
          </span>
        </Button>
      }
      items={[
        { label: t("themeLight"), icon: <Sun />, onSelect: () => setTheme("light") },
        { label: t("themeDark"), icon: <Moon />, onSelect: () => setTheme("dark") },
        { label: t("themeSystem"), icon: <Monitor />, onSelect: () => setTheme("system") },
      ]}
    />
  );
}

function LanguageSwitcher() {
  const t = useTranslations("nav");
  const locale = useLocale();
  const switchTo = (next: "en" | "ar") => navigateToDocumentLocale(next);
  return (
    <DropdownMenu
      trigger={
        <Button variant="ghost" size="icon" aria-label={t("language")} title={t("language")}>
          <Languages />
        </Button>
      }
      items={[
        {
          label: "English",
          icon: locale === "en" ? <Check /> : <span className="size-4" />,
          onSelect: () => switchTo("en"),
        },
        {
          label: "العربية",
          icon: locale === "ar" ? <Check /> : <span className="size-4" />,
          onSelect: () => switchTo("ar"),
        },
      ]}
    />
  );
}

function NotificationCenter({
  notifications,
  unreadCount,
  viewAllHref,
}: {
  notifications: ShellNotification[];
  unreadCount?: number;
  viewAllHref: string;
}) {
  const t = useTranslations("notifications");
  const locale = useLocale();
  const router = useRouter();
  const [pending, start] = useTransition();
  const live = useGuide()?.unread;
  const unread = live ?? unreadCount ?? notifications.filter((n) => !n.read_at).length;
  const markRead = viewAllHref === "/admin/notifications" ? markPlatformInboxRead : markNotificationsRead;
  return (
    <Popover
      align="end"
      label={t("title")}
      onOpenChange={(open) => {
        // Someone wrote while this page was open: fetch the message the badge already counts.
        if (open && live !== undefined && live !== unreadCount) router.refresh();
      }}
      className="w-[min(24rem,calc(100vw-1.5rem))] overflow-hidden p-0"
      trigger={
        <Button
          variant="ghost"
          size="icon"
          aria-label={`${t("title")}${unread ? ` — ${t("unread", { count: unread })}` : ""}`}
          className="relative"
        >
          <Bell aria-hidden="true" />
          {unread > 0 ? (
            <span aria-hidden="true" data-count={unread > 9 ? "9+" : unread} className={dashboardShell.unreadCount} />
          ) : null}
        </Button>
      }
    >
      <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
        <p className="text-sm font-semibold">{t("title")}</p>
        {unread > 0 ? (
          <Button
            variant="link"
            size="xs"
            loading={pending}
            onClick={() =>
              start(async () => {
                await markRead();
                router.refresh();
              })
            }
          >
            {t("markAllRead")}
          </Button>
        ) : null}
      </div>
      <ul
        className={cn("divide-y divide-border overflow-y-auto", dashboardShell.notificationList)}
        tabIndex={notifications.length > 0 ? 0 : undefined}
        aria-label={t("title")}
        aria-live="polite"
      >
        {notifications.length === 0 ? <li className="px-4 py-8 text-center text-sm text-muted">{t("empty")}</li> : null}
        {notifications.map((n) => (
          <li key={n.id}>
            <button
              type="button"
              className="block w-full px-4 py-3 text-start hover:bg-surface-muted"
              onClick={() =>
                start(async () => {
                  if (!n.read_at) await markRead([n.id]);
                  if (n.link && n.link.startsWith("/") && !n.link.startsWith("//")) router.push(`/${locale}${n.link}`);
                  else router.refresh();
                })
              }
            >
              <p className={cn("text-sm", !n.read_at && "font-semibold")}>
                {!n.read_at ? (
                  <span className="me-1.5 inline-block size-1.5 rounded-full bg-primary align-middle" aria-hidden />
                ) : null}
                {notificationText(n.title, locale)}
              </p>
              {n.body ? (
                <p className="mt-0.5 line-clamp-2 text-xs text-muted">{notificationText(n.body, locale)}</p>
              ) : null}
              <p className="mt-1 text-2xs text-subtle">
                <RelativeTime value={n.created_at} locale={locale} />
              </p>
            </button>
          </li>
        ))}
      </ul>
      <div className="border-t border-border px-4 py-2 text-center">
        <Link href={viewAllHref} className="text-xs font-medium text-primary hover:underline">
          {t("viewAll")}
        </Link>
      </div>
    </Popover>
  );
}

function NetworkStatus() {
  const t = useTranslations("common");
  const online = useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );
  useEffect(() => {
    const on = () => toast.success(t("backOnline"));
    window.addEventListener("online", on);
    return () => window.removeEventListener("online", on);
  }, [t]);
  if (online) return null;
  return (
    <div
      className="flex items-center justify-center gap-2 bg-warning-soft px-4 py-1.5 text-xs font-medium text-warning"
      role="status"
    >
      <WifiOff className="size-3.5" />
      {t("offline")}
    </div>
  );
}

function subscribeFullscreen(callback: () => void) {
  document.addEventListener("fullscreenchange", callback);
  return () => document.removeEventListener("fullscreenchange", callback);
}
function fullscreenSnapshot(): "unavailable" | "off" | "on" {
  if (document.fullscreenElement) return "on";
  return document.fullscreenEnabled && typeof document.documentElement.requestFullscreen === "function"
    ? "off"
    : "unavailable";
}
const fullscreenServerSnapshot = () => "unavailable" as const;

export function AppShell({
  portal,
  nav,
  workspaceFavoriteScope,
  navigationBadges,
  user,
  organizations = [],
  currentOrg,
  platformBranding,
  superAdminDashboardChrome = false,
  notifications,
  unreadCount,
  pageActions = [],
  searchPages,
  quickCreate,
  settingsEntries = [],
  banner,
  sectionNav,
  children,
}: ShellProps) {
  const { setTheme } = useTheme();
  const t = useTranslations("nav");
  const tc = useTranslations("common");
  const selectorText = useTranslations("workspaceSelectorPreferences");
  const pageActionText = useTranslations("pageActions");
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const workspace = portal === "workspace";
  const parentRoute = workspace ? workspaceParentRoute(pathname, nav) : undefined;
  const fullscreen = useSyncExternalStore(subscribeFullscreen, fullscreenSnapshot, fullscreenServerSnapshot);
  const goToParent = () => {
    if (parentRoute) requestUnsavedNavigation(() => router.push("/" + locale + parentRoute.href));
  };
  const toggleFullscreen = () => {
    if (!workspace) return;
    const action = document.fullscreenElement
      ? () => document.exitFullscreen()
      : document.fullscreenEnabled
        ? () => document.documentElement.requestFullscreen()
        : null;
    if (action) void action().catch(() => toast.error(t("fullscreenUnavailable")));
  };
  const platformChrome =
    portal === "platform" && superAdminDashboardChrome && (pathname === "/admin" || pathname.startsWith("/admin/"));
  const contextLabel = workspace ? (currentOrg?.name ?? t("groupWorkspace")) : t("superAdmin");
  const accountRole = workspace
    ? (organizations.find((org) => org.id === currentOrg?.id)?.role ?? t("groupWorkspace"))
    : t("superAdmin");
  const searchLabel = workspace ? t("searchPlaceholder") : platformSearchCopy(locale).search;
  const collapsed = useUiStore((s) => s.sidebarCollapsed);
  const toggle = useUiStore((s) => s.toggleSidebar);
  const savedSidebarWidth = useUiStore((s) => s.sidebarWidth);
  const setCommandOpen = useUiStore((s) => s.setCommandOpen);
  const openShortcutHelp = useUiStore((s) => s.openShortcutHelp);
  const [mobileOpen, setMobileOpen] = useState(false);
  const hydrated = useHydrated();
  const isCollapsed = hydrated && collapsed;
  const sidebarWidth = hydrated ? normalizeSidebarWidth(savedSidebarWidth) : null;
  const branding = workspace ? undefined : platformBranding;
  const productName = branding?.name ?? "AJIX CRM";

  const switchOrg = (id: string) =>
    requestUnsavedNavigation(() => {
      void (async () => {
        const result = await setActiveOrganization(id);
        if (result.ok) {
          router.push(`/${locale}/app`);
          router.refresh();
        } else toast.error(result.error);
      })();
    });

  const makeOrgSwitcher = (mobile: boolean) =>
    portal === "workspace" && currentOrg ? (
      <DropdownMenu
        align="start"
        trigger={
          <button
            type="button"
            className={cn(
              dashboardShell.organizationSwitcher,
              isCollapsed && !mobile && dashboardShell.organizationSwitcherCompact,
            )}
            aria-label={`${currentOrg.name} — ${t("switchOrg")}`}
          >
            <span className={dashboardShell.organizationIcon}>
              {currentOrg.logoUrl ? (
                <Image
                  src={currentOrg.logoUrl}
                  alt=""
                  width={18}
                  height={18}
                  unoptimized
                  className="size-4 object-contain"
                />
              ) : (
                <Building2 className="size-3.5" />
              )}
            </span>
            {!isCollapsed || mobile ? (
              <>
                <span className="min-w-0 flex-1 truncate font-medium">{currentOrg.name}</span>
                <ChevronsUpDown className="size-3.5 shrink-0" aria-hidden />
              </>
            ) : null}
          </button>
        }
        items={[
          { type: "label", label: t("switchOrg") },
          ...organizations.map((o) => ({
            label: [
              o.name,
              o.role,
              o.access === "read" ? t("workspaceReadOnly") : t("workspaceActive"),
              o.isDefault ? selectorText("defaultBadge") : null,
            ]
              .filter(Boolean)
              .join(" · "),
            disabled: o.id === currentOrg.id,
            icon:
              o.id === currentOrg.id ? (
                <Check />
              ) : o.logoUrl ? (
                <Image src={o.logoUrl} alt="" width={18} height={18} unoptimized className="size-4 object-contain" />
              ) : (
                <Building2 className="size-4" />
              ),
            onSelect: () => void switchOrg(o.id),
          })),
          { label: selectorText("manageWorkspaces"), href: `/${locale}/workspaces`, icon: <Building2 /> },
          ...(organizations.some((o) => o.id !== currentOrg.id)
            ? []
            : [
                {
                  type: "label" as const,
                  label: t("noOtherWorkspaces"),
                },
              ]),
        ]}
      />
    ) : null;

  const profileHref = workspace ? "/app/profile" : platformChrome ? "/admin/settings?tab=profile" : "/admin/profile";
  const avatar = <Avatar name={user.name} src={user.avatarUrl} className={dashboardShell.profileAvatar} />;

  const leaveSession = () =>
    requestUnsavedNavigation(() => {
      void (async () => {
        clearDrafts();
        await signOut();
        router.push("/" + locale + "/login");
        router.refresh();
      })();
    });
  const sidebarContent = (mobile: boolean) => {
    const rail = isCollapsed && !mobile;
    return (
      <>
        <div className={cn(dashboardShell.brand, rail && dashboardShell.brandCompact)}>
          <Link href={workspace ? WORKSPACE_ENTRY : "/admin"} aria-label={productName}>
            {rail ? (
              <Image
                src="/ajix-admin-icon.svg"
                width={32}
                height={32}
                alt=""
                unoptimized
                className={dashboardShell.sidebarIcon}
              />
            ) : (
              <Image
                src={branding?.logo ?? "/ajix-admin-full-logo.svg"}
                alt=""
                unoptimized
                width={208}
                height={26}
                className={dashboardShell.fullLogo}
              />
            )}
          </Link>
        </div>
        {currentOrg && workspace ? (
          <div className={dashboardShell.organizationRow}>{makeOrgSwitcher(mobile)}</div>
        ) : null}
        <NavList
          key={workspaceFavoriteScope ?? portal}
          workspace={workspace}
          nav={nav}
          workspaceFavoriteScope={workspace ? workspaceFavoriteScope : undefined}
          navigationBadges={workspace ? navigationBadges : undefined}
          collapsed={rail}
          onNavigate={mobile ? () => setMobileOpen(false) : undefined}
        />
        <div className={cn(dashboardShell.profileFooter, rail && dashboardShell.profileFooterCompact)}>
          <div className={dashboardShell.railTools}>
            <PoweredByBrand compact={rail} />
            {mobile ? (
              <span className="flex sm:hidden">
                <LanguageSwitcher />
                <ThemeSwitcher />
              </span>
            ) : null}
          </div>
          <div className={dashboardShell.sidebarProfile}>
            <Link
              href={profileHref}
              onClick={mobile ? () => setMobileOpen(false) : undefined}
              aria-label={rail ? t("profile") : `${user.name} ${accountRole} — ${t("profile")}`}
              className={dashboardShell.sidebarProfileLink}
            >
              {avatar}
              {rail ? null : (
                <span className={dashboardShell.sidebarProfileText}>
                  <span dir="auto">{user.name}</span> <small dir="auto">{accountRole}</small>
                </span>
              )}
            </Link>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={leaveSession}
              aria-label={t("signOut")}
              title={t("signOut")}
            >
              <LogOut className="rtl:rotate-180" aria-hidden="true" />
            </Button>
          </div>
        </div>
      </>
    );
  };

  const currentActions = portal === "workspace" ? pageActionsFor(pageActions, pathname) : [];

  return (
    <GuideProvider
      key={currentOrg?.id ?? portal}
      portal={workspace ? "workspace" : "platform"}
      name={user.name}
      unread={unreadCount ?? notifications.filter((n) => !n.read_at).length}
    >
      <div className={dashboardShell.chrome}>
        <a
          href="#main"
          className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:start-3 focus:top-3"
        >
          {tc("skipToContent")}
        </a>
        <m.aside
          layoutRoot
          data-collapsed={isCollapsed}
          style={!isCollapsed && sidebarWidth !== null ? { width: sidebarWidth } : undefined}
          className={dashboardShell.sidebar}
        >
          <div className={dashboardShell.railPanel}>{sidebarContent(false)}</div>
          <button
            type="button"
            onClick={toggle}
            className={dashboardShell.collapseHandle}
            aria-expanded={!isCollapsed}
            aria-label={isCollapsed ? t("expand") : t("collapse")}
            title={isCollapsed ? t("expand") : t("collapse")}
          >
            <ChevronLeft aria-hidden="true" />
          </button>
        </m.aside>
        <Sheet open={mobileOpen} onOpenChange={setMobileOpen} side="start" title={productName}>
          <div className={dashboardShell.drawer}>{sidebarContent(true)}</div>
        </Sheet>

        <div className="flex min-w-0 flex-1 flex-col">
          <NavigationProgress />
          <NetworkStatus />
          {banner}
          <header className={dashboardShell.topbar}>
            <Button
              variant="ghost"
              size="icon"
              className="-ms-2 lg:hidden"
              onClick={() => setMobileOpen(true)}
              aria-label={t("openMenu")}
            >
              <Menu />
            </Button>
            <span className={dashboardShell.contextLabel} dir="auto">
              {contextLabel}
            </span>
            {parentRoute ? (
              <Button
                variant="ghost"
                size="icon-sm"
                className="-ms-2 hidden shrink-0 xl:inline-flex"
                onClick={goToParent}
                aria-label={t("backToModule", { module: t(parentRoute.labelKey) })}
                title={t("backToModule", { module: t(parentRoute.labelKey) })}
              >
                <ChevronLeft className="rtl:rotate-180" aria-hidden />
              </Button>
            ) : null}
            <button
              type="button"
              className={dashboardShell.platformSearch}
              data-shell-search=""
              aria-haspopup="dialog"
              onClick={() => setCommandOpen(true)}
              aria-label={`${searchLabel} Ctrl K`}
            >
              <Search size={16} aria-hidden="true" />
              <span>{searchLabel}</span> <kbd aria-hidden="true">Ctrl K</kbd>
            </button>
            <div className={dashboardShell.actions}>
              {currentActions.length > 0 ? (
                <DropdownMenu
                  trigger={
                    <Button
                      size="icon"
                      variant="ghost"
                      className="hidden sm:inline-flex"
                      aria-label={pageActionText("menu")}
                      title={pageActionText("menu")}
                    >
                      <Zap aria-hidden />
                    </Button>
                  }
                  items={[
                    { type: "label", label: pageActionText("menu") },
                    ...currentActions.map((action) => ({ label: action.label, href: `/${locale}${action.href}` })),
                  ]}
                />
              ) : null}
              {workspace && quickCreate.length > 0 ? (
                <DropdownMenu
                  trigger={
                    <Button
                      variant="outline"
                      size="sm"
                      className={dashboardShell.workspaceCreate}
                      aria-label={t("quickCreate")}
                    >
                      <Plus aria-hidden />
                      <span>{t("quickCreate")}</span>
                    </Button>
                  }
                  items={quickCreate.map((q) => ({ label: q.label, href: `/${locale}${q.href}` }))}
                />
              ) : null}
              <FloatingGuide />
              {platformChrome ? <PlatformStatus /> : null}
              <NotificationCenter
                notifications={notifications}
                unreadCount={unreadCount}
                viewAllHref={workspace ? "/app/notifications" : "/admin/notifications"}
              />
              <span className="hidden sm:flex">
                <LanguageSwitcher />
                <ThemeSwitcher />
              </span>
              <DropdownMenu
                trigger={
                  <button type="button" className={dashboardShell.profile} aria-label={user.name}>
                    {avatar}
                  </button>
                }
                items={[
                  { type: "label", label: user.email },
                  {
                    label: t("profile"),
                    icon: <UserRound />,
                    href: `/${locale}${profileHref}`,
                  },
                  ...(parentRoute
                    ? [
                        {
                          label: t("backToModule", { module: t(parentRoute.labelKey) }),
                          icon: <ChevronLeft className="rtl:rotate-180" />,
                          onSelect: goToParent,
                        },
                      ]
                    : []),
                  ...(workspace && fullscreen !== "unavailable"
                    ? [
                        {
                          label: t(fullscreen === "on" ? "exitFullscreen" : "enterFullscreen"),
                          icon: fullscreen === "on" ? <Minimize /> : <Maximize />,
                          onSelect: toggleFullscreen,
                        },
                      ]
                    : []),
                  ...(workspace && nav.some((group) => group.items.some((item) => item.href === "/app/support"))
                    ? [{ label: t("helpCenter"), icon: <CircleHelp />, href: `/${locale}/app/help` }]
                    : []),
                  ...(portal === "workspace" && user.platformHref
                    ? [{ label: t("goToAdmin"), icon: <Shield />, href: `/${locale}${user.platformHref}` }]
                    : []),
                  ...(portal === "platform" && user.hasWorkspace
                    ? [{ label: t("goToWorkspace"), icon: <Building2 />, href: `/${locale}/app` }]
                    : []),
                  ...(workspace
                    ? [
                        {
                          label: t("preferences"),
                          icon: <SlidersHorizontal />,
                          href: `/${locale}/app/profile#preferences`,
                        },
                      ]
                    : []),
                  { label: t("keyboardShortcuts"), icon: <Keyboard />, onSelect: openShortcutHelp },
                  {
                    label: locale === "ar" ? "English" : "العربية",
                    icon: <Languages />,
                    phoneOnly: true,
                    onSelect: () => navigateToDocumentLocale(locale === "ar" ? "en" : "ar"),
                  },
                  ...(
                    [
                      ["light", "themeLight", <Sun key="light" />],
                      ["dark", "themeDark", <Moon key="dark" />],
                      ["system", "themeSystem", <Monitor key="system" />],
                    ] as const
                  ).map(([value, label, icon]) => ({
                    label: `${t("theme")}: ${t(label)}`,
                    icon,
                    phoneOnly: true,
                    onSelect: () => setTheme(value),
                  })),
                  { type: "separator" as const },
                  {
                    label: t("signOut"),
                    icon: <LogOut />,
                    onSelect: leaveSession,
                  },
                ]}
              />
            </div>
          </header>
          {sectionNav}
          <main
            id="main"
            data-optimus-content={platformChrome && pathname === "/admin" ? "dashboard" : "module"}
            className={dashboardShell.main}
            tabIndex={-1}
          >
            {children}
          </main>
        </div>
        <CommandPalette
          key={workspaceFavoriteScope ?? currentOrg?.id ?? portal}
          nav={nav}
          quickCreate={quickCreate}
          navigationOnly={!workspace}
          workspaceChoices={workspace ? organizations.filter((org) => org.id !== currentOrg?.id) : []}
          switchWorkspace={switchOrg}
          settingsEntries={settingsEntries}
          pages={searchPages}
        />
      </div>
    </GuideProvider>
  );
}
