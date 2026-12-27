"use client";

import {
  Bell,
  Building2,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  CircleHelp,
  Languages,
  LogOut,
  Menu,
  Maximize,
  Minimize,
  Monitor,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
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
import { useLocale, useTranslations } from "next-intl";
import { useTheme } from "@/components/theme-runtime";
import { requestUnsavedNavigation } from "@/components/forms/unsaved-navigation-request";
import { useRouter } from "next/navigation";
import { NavigationProgress } from "./navigation-progress";
import { navigateToDocumentLocale } from "@/i18n/document-locale";
import { useEffect, useState, useSyncExternalStore, useTransition, type ReactNode } from "react";
import { toast } from "sonner";
import type { NavGroup } from "@/config/navigation";
import { WORKSPACE_ENTRY } from "@/features/profile/workspace-landing-model";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { DropdownMenu, Popover, Sheet, Tooltip } from "@/components/ui/overlay";
import { dashboardPreviewCopy } from "@/features/platform/dashboard-preview-release-copy";
import { governanceCopy } from "@/features/platform/governance-copy";
import { markPlatformInboxRead } from "@/features/platform/notification-preferences-actions";
import { platformUsageCopy } from "@/features/platform/platform-usage-copy";
import { markNotificationsRead, setActiveOrganization, signOut } from "@/features/shell/actions";
import { Link, usePathname } from "@/i18n/navigation";
import { RelativeTime } from "@/components/shared/relative-time";
import { cn } from "@/lib/utils";
import { useUiStore } from "@/stores/ui";
import { CommandPalette, type QuickCreateItem } from "./command-palette";
import { platformSearchCopy } from "@/features/platform/platform-record-search";
import { WorkspaceFavoritePicker, useNavigationOrder, useWorkspaceFavorites } from "./workspace-favorites";
import { WorkspaceSidebarRecents } from "./workspace-sidebar-recents";
import { groupFavorites } from "./workspace-favorites-model";
import { NavIcon } from "./nav-icon";
import { pageActionsFor, type PageAction } from "@/features/shell/page-actions-model";
import { PoweredByBrand } from "./powered-by-brand";
import { PlatformStatus } from "./platform-status";
import { BrandMark as ProductMark } from "./brand-lockup";
import dashboardShell from "./dashboard-shell.module.css";
import { SidebarWidthControl } from "./sidebar-width-control";
import { normalizeSidebarWidth } from "./sidebar-width-model";
import type { SettingsSearchEntry } from "@/features/settings/settings-sections";
import { clearDrafts } from "@/components/forms/record-draft";
import { filterNavigation } from "./navigation-filter";
import { WorkspaceNavigationGroup } from "./workspace-navigation-group";
import { workspaceParentRoute } from "./workspace-shell-controls-model";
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
  quickCreate: QuickCreateItem[];
  settingsEntries?: SettingsSearchEntry[];
  banner?: ReactNode;
  children: ReactNode;
};

function BrandMark({
  collapsed,
  portal,
  name,
  logo,
}: {
  collapsed: boolean;
  portal: "workspace" | "platform";
  name: string;
  logo?: string | null;
}) {
  const t = useTranslations("nav");
  return (
    <div className="flex items-center gap-2.5">
      {logo ? (
        <Image src={logo} alt="" unoptimized width={36} height={36} className="size-9 shrink-0 object-contain" />
      ) : (
        <ProductMark className="size-9" />
      )}
      {!collapsed ? (
        <span className="min-w-0 leading-tight">
          <span className="block truncate text-sm font-semibold tracking-tight">{name}</span>
          {portal === "platform" ? (
            <span className="block text-2xs font-medium text-primary">{t("superAdmin")}</span>
          ) : null}
        </span>
      ) : null}
    </div>
  );
}

function NavList({
  nav: availableNav,
  collapsed,
  onNavigate,
  optimus,
  workspaceFavoriteScope,
  navigationBadges,
  workspace,
}: {
  nav: NavGroup[];
  collapsed: boolean;
  onNavigate?: () => void;
  optimus: boolean;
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
  const [filter, setFilter] = useState("");
  const filtering = workspace && !collapsed && Boolean(filter.trim());
  const grouped = groupFavorites(nav, favorites.items);
  const navigation = filtering ? filterNavigation(nav, filter, (item) => t(item.labelKey)) : grouped;
  const isActive = (href: string) => {
    if (href === "/app" || href === "/admin") return pathname === href;
    if (href === "/app/deals" && pathname.startsWith("/app/deals/board")) return false;
    return pathname === href || pathname.startsWith(`${href}/`);
  };
  const activeHref = optimus
    ? nav
        .flatMap((group) => group.items)
        .reduce<string | undefined>((best, item) => {
          return isActive(item.href) && (!best || item.href.length > best.length) ? item.href : best;
        }, undefined)
    : undefined;
  return (
    <nav
      aria-label={t("mainMenu")}
      data-collapsed={optimus ? collapsed : undefined}
      className={cn("flex-1 scrollbar-thin space-y-5 overflow-y-auto px-3 py-4", optimus && dashboardShell.navigation)}
    >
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
        <p role="status" className="px-2 text-sm text-muted">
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
        const activeGroup = group.items.some((item) => (optimus ? item.href === activeHref : isActive(item.href)));
        const items = (
          <ul className="space-y-0.5">
            {group.items.map((item) => {
              const active = optimus ? item.href === activeHref : isActive(item.href);
              const badge = workspace ? navigationBadges?.[item.key as keyof NavigationBadges] : undefined;
              const badgeLabel = badge ? t(badge.label, { count: badge.count }) : undefined;
              const link = (
                <Link
                  href={item.href}
                  onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
                  aria-label={badgeLabel ? t(item.labelKey) + " (" + badgeLabel + ")" : undefined}
                  className={cn(
                    "flex min-h-9 items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-colors",
                    active
                      ? "bg-sidebar-active font-semibold text-sidebar-active-foreground"
                      : "text-sidebar-foreground hover:bg-surface-muted",
                    collapsed && "justify-center px-0",
                  )}
                >
                  <NavIcon name={item.icon} className={cn("size-4 shrink-0", active ? "text-primary" : "text-muted")} />
                  {collapsed ? (
                    <span className="sr-only">{t(item.labelKey)}</span>
                  ) : (
                    <span className="min-w-0 truncate">{t(item.labelKey)}</span>
                  )}
                  {badge ? (
                    <span
                      aria-hidden="true"
                      data-nav-badge={item.key}
                      className={cn(
                        "shrink-0 rounded-full bg-primary-soft px-1.5 py-0.5 text-[10px] leading-4 font-semibold text-primary-soft-foreground tabular-nums",
                        collapsed ? "absolute end-0 top-0" : "ms-auto",
                      )}
                    >
                      {navigationBadgeText(badge, locale)}
                    </span>
                  ) : null}
                </Link>
              );
              return (
                <li key={item.key}>
                  {collapsed ? (
                    <Tooltip
                      content={badgeLabel ? t(item.labelKey) + " (" + badgeLabel + ")" : t(item.labelKey)}
                      side={optimus && locale === "ar" ? "left" : "right"}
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
            {!collapsed ? (
              <p className="mb-1.5 px-2 text-2xs font-semibold tracking-wider text-subtle uppercase">{label}</p>
            ) : null}
            {items}
          </div>
        );
      })}
    </nav>
  );
}

const noopSubscribe = () => () => {};
/** True after hydration; false during SSR and the hydration render. */
function useHydrated() {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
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

function ThemeSwitcher({ optimus = false }: { optimus?: boolean }) {
  const t = useTranslations("nav");
  const { theme, resolvedTheme, setTheme } = useTheme();
  const mounted = useHydrated();
  const activeTheme = optimus ? resolvedTheme : theme;
  const Icon = !mounted ? Monitor : activeTheme === "dark" ? Moon : activeTheme === "light" ? Sun : Monitor;
  return (
    <DropdownMenu
      trigger={
        <Button variant="ghost" size="icon" aria-label={t("theme")} title={t("theme")}>
          {optimus ? (
            <span key={activeTheme} className={dashboardShell.toolIcon}>
              <Icon className="size-4" aria-hidden="true" />
            </span>
          ) : (
            <Icon />
          )}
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
  optimus = false,
}: {
  notifications: ShellNotification[];
  unreadCount?: number;
  viewAllHref: string;
  optimus?: boolean;
}) {
  const t = useTranslations("notifications");
  const locale = useLocale();
  const router = useRouter();
  const [pending, start] = useTransition();
  const unread = unreadCount ?? notifications.filter((n) => !n.read_at).length;
  const markRead = viewAllHref === "/admin/notifications" ? markPlatformInboxRead : markNotificationsRead;
  return (
    <Popover
      align="end"
      label={t("title")}
      className={optimus ? cn("p-0", dashboardShell.notificationPopover) : "w-80 p-0"}
      trigger={
        <Button
          variant="ghost"
          size="icon"
          aria-label={`${t("title")}${unread ? ` — ${t("unread", { count: unread })}` : ""}`}
          className="relative"
        >
          <Bell className={optimus ? "size-4" : undefined} aria-hidden="true" />
          {unread > 0 ? (
            <span
              className={cn(
                "absolute end-1.5 top-1.5 flex size-4 items-center justify-center rounded-full bg-danger text-[9px] font-bold text-white",
                optimus && dashboardShell.unreadCount,
              )}
            >
              {unread > 9 ? "9+" : unread}
            </span>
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
        className={cn("max-h-96 divide-y divide-border overflow-y-auto", optimus && dashboardShell.notificationList)}
        tabIndex={optimus && notifications.length > 0 ? 0 : undefined}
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
                {n.title}
              </p>
              {n.body ? <p className="mt-0.5 line-clamp-2 text-xs text-muted">{n.body}</p> : null}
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
  quickCreate,
  settingsEntries = [],
  banner,
  children,
}: ShellProps) {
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
  const optimus = workspace || platformChrome;
  const contextLabel = workspace ? (currentOrg?.name ?? t("groupWorkspace")) : t("superAdmin");
  const accountRole = workspace
    ? (organizations.find((org) => org.id === currentOrg?.id)?.role ?? t("groupWorkspace"))
    : t("superAdmin");
  const searchLabel = workspace ? t("searchPlaceholder") : platformSearchCopy(locale).search;
  let chromeTitle = "";
  if (optimus) {
    const current = nav
      .flatMap((group) => group.items)
      .reduce<(typeof nav)[number]["items"][number] | undefined>((best, item) => {
        const matched =
          pathname === item.href ||
          (item.href !== "/admin" && item.href !== "/app" && pathname.startsWith(item.href + "/"));
        return matched && (!best || item.href.length > best.href.length) ? item : best;
      }, undefined);
    if (current) chromeTitle = t(current.labelKey);
    else if (workspace) {
      const own = (["notifications", "profile"] as const).find((key) => pathname === "/app/" + key);
      chromeTitle = t(own ?? "groupWorkspace");
    } else {
      switch (pathname.split("/")[2]) {
        case "search":
          chromeTitle = t("platformRecordSearch");
          break;
        case "usage":
          chromeTitle = platformUsageCopy(locale).title;
          break;
        case "governance":
          chromeTitle = governanceCopy(locale).title;
          break;
        case "releases":
          chromeTitle = dashboardPreviewCopy(locale).title;
          break;
        case "notifications":
          chromeTitle = t("notifications");
          break;
        case "profile":
          chromeTitle = t("profile");
          break;
        case "roles":
          chromeTitle = t("platformRoles");
          break;
        case "users":
          chromeTitle = t("platformUsers");
          break;
        default:
          chromeTitle = t("groupPlatform");
      }
    }
  }
  const collapsed = useUiStore((s) => s.sidebarCollapsed);
  const toggle = useUiStore((s) => s.toggleSidebar);
  const savedSidebarWidth = useUiStore((s) => s.sidebarWidth);
  const setSidebarWidth = useUiStore((s) => s.setSidebarWidth);
  const setCommandOpen = useUiStore((s) => s.setCommandOpen);
  const openShortcutHelp = useUiStore((s) => s.openShortcutHelp);
  const [mobileOpen, setMobileOpen] = useState(false);
  const hydrated = useHydrated();
  const isCollapsed = hydrated && collapsed;
  const sidebarWidth = hydrated ? normalizeSidebarWidth(savedSidebarWidth) : null;
  const branding = portal === "platform" ? platformBranding : undefined;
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
            aria-label={t("switchOrg")}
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

  const profileHref = workspace ? "/app/profile" : "/admin/settings?tab=profile";
  const platformAvatar = <Avatar name={user.name} src={user.avatarUrl} className={dashboardShell.profileAvatar} />;

  const leaveSession = () =>
    requestUnsavedNavigation(() => {
      void (async () => {
        clearDrafts();
        await signOut();
        router.push("/" + locale + "/login");
        router.refresh();
      })();
    });
  const sidebarContent = (mobile: boolean) => (
    <>
      <div
        className={cn(
          "flex h-14 items-center border-b border-border px-4",
          isCollapsed && !mobile && "justify-center px-2",
          optimus && dashboardShell.brand,
        )}
      >
        <Link href={portal === "platform" ? "/admin" : WORKSPACE_ENTRY} aria-label={productName}>
          {optimus ? (
            isCollapsed && !mobile ? (
              <Image
                src="/ajix-admin-icon.svg"
                width={32}
                height={32}
                alt=""
                unoptimized
                className={dashboardShell.sidebarIcon}
              />
            ) : branding?.logo ? (
              <Image
                src={branding.logo}
                alt=""
                unoptimized
                width={184}
                height={46}
                className={dashboardShell.fullLogo}
              />
            ) : (
              <Image
                src="/ajix-admin-full-logo.svg"
                alt=""
                unoptimized
                width={208}
                height={26}
                className={dashboardShell.fullLogo}
              />
            )
          ) : (
            <BrandMark collapsed={isCollapsed && !mobile} portal={portal} name={productName} logo={branding?.logo} />
          )}
        </Link>
      </div>
      {currentOrg && portal === "workspace" ? (
        <div className={cn("px-3 pt-3", isCollapsed && !mobile && "px-2")}>{makeOrgSwitcher(mobile)}</div>
      ) : null}
      <NavList
        key={workspaceFavoriteScope ?? portal}
        workspace={workspace}
        nav={nav}
        workspaceFavoriteScope={workspace ? workspaceFavoriteScope : undefined}
        navigationBadges={workspace ? navigationBadges : undefined}
        collapsed={isCollapsed && !mobile}
        optimus={optimus}
        onNavigate={mobile ? () => setMobileOpen(false) : undefined}
      />
      {optimus ? (
        <div className={dashboardShell.profileFooter}>
          {!mobile && !isCollapsed ? (
            <SidebarWidthControl width={sidebarWidth} defaultWidth={272} onChange={setSidebarWidth} />
          ) : null}

          <PoweredByBrand
            compact={isCollapsed && !mobile}
            className={cn(dashboardShell.poweredBy, isCollapsed && !mobile && dashboardShell.poweredByCompact)}
          />
          <div
            className={cn(
              dashboardShell.sidebarProfile,
              isCollapsed && !mobile && dashboardShell.sidebarProfileCompact,
            )}
          >
            <Link
              href={profileHref}
              onClick={mobile ? () => setMobileOpen(false) : undefined}
              aria-label={t("profile")}
              className={dashboardShell.sidebarProfileLink}
            >
              {platformAvatar}
              {!isCollapsed || mobile ? (
                <>
                  <span className={dashboardShell.sidebarProfileText}>
                    <span>{user.name}</span>
                    <small>{accountRole}</small>
                  </span>
                </>
              ) : null}
            </Link>
            <Button
              variant="ghost"
              size="icon"
              className={dashboardShell.sidebarLogout}
              onClick={leaveSession}
              aria-label={t("signOut")}
              title={t("signOut")}
            >
              <LogOut className="size-4 rtl:rotate-180" aria-hidden="true" />
            </Button>
          </div>
        </div>
      ) : null}
      {!mobile && !optimus ? (
        <div className="border-t border-border p-2">
          {!isCollapsed ? (
            <SidebarWidthControl width={sidebarWidth} defaultWidth={256} onChange={setSidebarWidth} />
          ) : null}
          <Button
            variant="ghost"
            size="sm"
            className={cn("w-full justify-start text-muted", isCollapsed && "justify-center")}
            onClick={toggle}
            aria-label={isCollapsed ? t("expand") : t("collapse")}
          >
            {isCollapsed ? <PanelLeftOpen className="rtl:rotate-180" /> : <PanelLeftClose className="rtl:rotate-180" />}
            {!isCollapsed ? t("collapse") : null}
          </Button>
        </div>
      ) : null}
    </>
  );

  const currentActions = portal === "workspace" ? pageActionsFor(pageActions, pathname) : [];
  const toolbarActions = (
    <>
      <NotificationCenter
        notifications={notifications}
        unreadCount={unreadCount}
        optimus={optimus}
        viewAllHref={portal === "platform" ? "/admin/notifications" : "/app/notifications"}
      />
      <LanguageSwitcher />
      <ThemeSwitcher optimus={optimus} />
    </>
  );

  return (
    <div className={cn("flex min-h-dvh", optimus && dashboardShell.chrome)}>
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:start-3 focus:top-3"
      >
        {tc("skipToContent")}
      </a>
      <aside
        data-collapsed={optimus ? isCollapsed : undefined}
        style={!isCollapsed && sidebarWidth !== null ? { width: sidebarWidth } : undefined}
        className={cn(
          "sticky top-0 hidden h-dvh shrink-0 flex-col border-e border-border bg-sidebar transition-[width] duration-200 lg:flex",
          isCollapsed ? "w-16" : "w-64",
          optimus && dashboardShell.sidebar,
        )}
      >
        {sidebarContent(false)}
        {optimus ? (
          <button
            type="button"
            className={cn(dashboardShell.edgeToggle, isCollapsed && dashboardShell.edgeToggleCollapsed)}
            onClick={toggle}
            aria-expanded={!isCollapsed}
            aria-label={isCollapsed ? t("expand") : t("collapse")}
            title={isCollapsed ? t("expand") : t("collapse")}
          >
            {isCollapsed ? (
              <ChevronRight className="rtl:rotate-180" aria-hidden="true" />
            ) : (
              <ChevronLeft className="rtl:rotate-180" aria-hidden="true" />
            )}
          </button>
        ) : null}
      </aside>
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen} side="start" title={productName}>
        <div
          className={cn(
            "-mx-5 -my-4 flex h-full flex-col",
            optimus && dashboardShell.chrome,
            optimus && dashboardShell.drawer,
          )}
        >
          {sidebarContent(true)}
        </div>
      </Sheet>

      <div className="flex min-w-0 flex-1 flex-col">
        <NavigationProgress />
        <NetworkStatus />
        {banner}
        <header
          className={cn(
            "sticky top-0 z-30 flex h-16 items-center gap-2 border-b border-border px-3 sm:px-5",
            optimus ? dashboardShell.topbar : "glass",
            workspace && dashboardShell.workspaceTopbar,
          )}
        >
          <Button
            variant="ghost"
            size="icon"
            className={cn("lg:hidden", optimus && dashboardShell.mobileToggle)}
            onClick={() => setMobileOpen(true)}
            aria-label={t("openMenu")}
          >
            <Menu />
          </Button>
          {parentRoute ? (
            <Button
              variant="ghost"
              size="icon"
              className="hidden shrink-0 xl:inline-flex"
              onClick={goToParent}
              aria-label={t("backToModule", { module: t(parentRoute.labelKey) })}
              title={t("backToModule", { module: t(parentRoute.labelKey) })}
            >
              <ChevronLeft className="rtl:rotate-180" aria-hidden />
            </Button>
          ) : null}
          {!optimus ? (
            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              className="flex h-9 w-full max-w-md items-center gap-2 rounded-md border border-border bg-surface-muted/60 px-3 text-sm text-subtle hover:border-border-strong"
              aria-label={portal === "platform" ? platformSearchCopy(locale).search : t("searchPlaceholder")}
            >
              <Search className="size-4" />
              <span className="truncate">
                {portal === "platform" ? platformSearchCopy(locale).search : t("searchPlaceholder")}
              </span>
              <kbd className="ms-auto hidden rounded border border-border bg-surface px-1.5 font-sans text-2xs text-muted sm:inline">
                Ctrl / ⌘ K
              </kbd>
            </button>
          ) : (
            <div className={dashboardShell.context}>
              <span className={dashboardShell.contextTitle}>{chromeTitle}</span>
              <span className={dashboardShell.contextLabel}>{contextLabel}</span>
            </div>
          )}
          <div className={cn("ms-auto flex items-center gap-1", optimus && dashboardShell.actions)}>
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
                    <Zap className="size-4" aria-hidden />
                  </Button>
                }
                items={[
                  { type: "label", label: pageActionText("menu") },
                  ...currentActions.map((action) => ({ label: action.label, href: `/${locale}${action.href}` })),
                ]}
              />
            ) : null}
            {portal === "workspace" && quickCreate.length > 0 ? (
              <DropdownMenu
                trigger={
                  <Button size="sm" className={dashboardShell.workspaceCreate} aria-label={t("quickCreate")}>
                    <Plus aria-hidden />
                    <span>{t("quickCreate")}</span>
                  </Button>
                }
                items={quickCreate.map((q) => ({ label: q.label, href: `/${locale}${q.href}` }))}
              />
            ) : null}
            {optimus ? (
              <>
                <button
                  type="button"
                  className={dashboardShell.platformSearch}
                  data-shell-search=""
                  aria-haspopup="dialog"
                  onClick={() => setCommandOpen(true)}
                  aria-label={searchLabel}
                >
                  <Search size={17} aria-hidden="true" />
                  <span>{searchLabel}</span>
                  <kbd aria-hidden="true">Ctrl K</kbd>
                </button>
                <div className={dashboardShell.utility}>
                  {platformChrome ? <PlatformStatus /> : null}
                  {toolbarActions}
                </div>
              </>
            ) : (
              toolbarActions
            )}
            {optimus ? <span className={dashboardShell.profileSeparator} aria-hidden="true" /> : null}
            <DropdownMenu
              trigger={
                <button
                  type="button"
                  className={cn("ms-1 rounded-full focus-visible:outline-2", optimus && dashboardShell.profile)}
                  aria-label={user.name}
                >
                  {optimus ? platformAvatar : <Avatar name={user.name} />}
                  {optimus ? (
                    <span className={dashboardShell.profileText} aria-hidden="true">
                      <span>{user.name}</span>
                      <small>{accountRole}</small>
                    </span>
                  ) : null}
                  {optimus ? <ChevronDown className={dashboardShell.profileChevron} aria-hidden="true" /> : null}
                </button>
              }
              items={[
                { type: "label", label: user.email },
                {
                  label: t("profile"),
                  icon: <UserRound />,
                  href: optimus
                    ? `/${locale}${profileHref}`
                    : portal === "platform"
                      ? `/${locale}/admin/profile`
                      : `/${locale}/app/profile`,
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
        <main
          id="main"
          data-optimus-content={
            optimus ? (platformChrome && pathname === "/admin" ? "dashboard" : "module") : undefined
          }
          className={cn(
            "flex-1 py-6 lg:py-8",
            optimus ? dashboardShell.main : "mx-auto w-full max-w-[1536px] px-4 sm:px-7 lg:px-9",
          )}
          tabIndex={-1}
        >
          {children}
        </main>
      </div>
      {portal === "workspace" || optimus ? (
        <CommandPalette
          key={workspaceFavoriteScope ?? currentOrg?.id ?? portal}
          nav={nav}
          quickCreate={quickCreate}
          navigationOnly={!workspace}
          workspaceChoices={workspace ? organizations.filter((org) => org.id !== currentOrg?.id) : []}
          switchWorkspace={switchOrg}
          settingsEntries={settingsEntries}
        />
      ) : null}
    </div>
  );
}
