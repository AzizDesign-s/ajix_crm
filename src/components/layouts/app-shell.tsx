"use client";

import {
  Bell,
  Building2,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  Languages,
  LogOut,
  Menu,
  Monitor,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Shield,
  Sun,
  UserRound,
  WifiOff,
} from "lucide-react";
import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import { useTheme } from "@/components/theme-runtime";
import { useRouter } from "next/navigation";
import { navigateToDocumentLocale } from "@/i18n/document-locale";
import { useEffect, useState, useSyncExternalStore, useTransition, type ReactNode } from "react";
import { toast } from "sonner";
import type { NavGroup } from "@/config/navigation";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { DropdownMenu, Popover, Sheet, Tooltip } from "@/components/ui/overlay";
import { dashboardPreviewCopy } from "@/features/platform/dashboard-preview-release-copy";
import { governanceCopy } from "@/features/platform/governance-copy";
import { markPlatformInboxRead } from "@/features/platform/notification-preferences-actions";
import { platformUsageCopy } from "@/features/platform/platform-usage-copy";
import { markNotificationsRead, setActiveOrganization, signOut } from "@/features/shell/actions";
import { Link, usePathname } from "@/i18n/navigation";
import { cn, formatRelative } from "@/lib/utils";
import { useUiStore } from "@/stores/ui";
import { CommandPalette, type QuickCreateItem } from "./command-palette";
import { platformSearchCopy } from "@/features/platform/platform-record-search";
import { NavIcon } from "./nav-icon";
import { PoweredByBrand } from "./powered-by-brand";
import { PlatformStatus } from "./platform-status";
import { BrandMark as ProductMark } from "./brand-lockup";
import dashboardShell from "./dashboard-shell.module.css";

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
  user: { name: string; email: string; isPlatform: boolean; hasWorkspace: boolean; avatarUrl?: string | null };
  organizations?: { id: string; name: string; role: string }[];
  currentOrg?: { id: string; name: string; logoUrl?: string | null };
  platformBranding?: { logo: string | null; name: string };
  superAdminDashboardChrome?: boolean;
  notifications: ShellNotification[];
  quickCreate: QuickCreateItem[];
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
  nav,
  collapsed,
  onNavigate,
  optimus,
}: {
  nav: NavGroup[];
  collapsed: boolean;
  onNavigate?: () => void;
  optimus: boolean;
}) {
  const t = useTranslations("nav");
  const locale = useLocale();
  const pathname = usePathname();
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
      aria-label="Main"
      data-collapsed={optimus ? collapsed : undefined}
      className={cn("scrollbar-thin flex-1 space-y-5 overflow-y-auto px-3 py-4", optimus && dashboardShell.navigation)}
    >
      {nav.map((group) => (
        <div key={group.key}>
          {!collapsed ? (
            <p className="mb-1.5 px-2 text-2xs font-semibold tracking-wider text-subtle uppercase">
              {t(group.labelKey)}
            </p>
          ) : null}
          <ul className="space-y-0.5">
            {group.items.map((item) => {
              const active = optimus ? item.href === activeHref : isActive(item.href);
              const link = (
                <Link
                  href={item.href}
                  onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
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
                    <span className="truncate">{t(item.labelKey)}</span>
                  )}
                </Link>
              );
              return (
                <li key={item.key}>
                  {collapsed ? (
                    <Tooltip content={t(item.labelKey)} side={optimus && locale === "ar" ? "left" : "right"}>
                      {link}
                    </Tooltip>
                  ) : (
                    link
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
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
  viewAllHref,
  optimus = false,
}: {
  notifications: ShellNotification[];
  viewAllHref: string;
  optimus?: boolean;
}) {
  const t = useTranslations("notifications");
  const locale = useLocale();
  const router = useRouter();
  const [pending, start] = useTransition();
  const unread = notifications.filter((n) => !n.read_at).length;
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
              <p className="mt-1 text-2xs text-subtle">{formatRelative(n.created_at, locale)}</p>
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

export function AppShell({
  portal,
  nav,
  user,
  organizations = [],
  currentOrg,
  platformBranding,
  superAdminDashboardChrome = false,
  notifications,
  quickCreate,
  banner,
  children,
}: ShellProps) {
  const t = useTranslations("nav");
  const tc = useTranslations("common");
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const workspace = portal === "workspace";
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
    else if (workspace) chromeTitle = t("groupWorkspace");
    else {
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
  const setCommandOpen = useUiStore((s) => s.setCommandOpen);
  const [mobileOpen, setMobileOpen] = useState(false);
  const hydrated = useHydrated();
  const isCollapsed = hydrated && collapsed;
  const branding = portal === "platform" ? platformBranding : undefined;
  const productName = branding?.name ?? "AJIX CRM";

  const switchOrg = async (id: string) => {
    const result = await setActiveOrganization(id);
    if (result.ok) {
      router.push(`/${locale}/app`);
      router.refresh();
    } else toast.error(result.error);
  };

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
              <Building2 className="size-3.5" />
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
            label: o.name,
            icon: o.id === currentOrg.id ? <Check /> : <span className="size-4" />,
            onSelect: () => void switchOrg(o.id),
          })),
        ]}
      />
    ) : null;

  const profileHref = workspace ? "/app/profile" : "/admin/settings?tab=profile";
  const platformAvatar = <Avatar name={user.name} src={user.avatarUrl} className={dashboardShell.profileAvatar} />;

  const leaveSession = async () => {
    await signOut();
    router.push("/" + locale + "/login");
    router.refresh();
  };
  const sidebarContent = (mobile: boolean) => (
    <>
      <div
        className={cn(
          "flex h-14 items-center border-b border-border px-4",
          isCollapsed && !mobile && "justify-center px-2",
          optimus && dashboardShell.brand,
        )}
      >
        <Link href={portal === "platform" ? "/admin" : "/app"} aria-label={productName}>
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
        nav={nav}
        collapsed={isCollapsed && !mobile}
        optimus={optimus}
        onNavigate={mobile ? () => setMobileOpen(false) : undefined}
      />
      {optimus ? (
        <div className={dashboardShell.profileFooter}>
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

  const toolbarActions = (
    <>
      <NotificationCenter
        notifications={notifications}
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
                ...(portal === "workspace" && user.isPlatform
                  ? [{ label: t("goToAdmin"), icon: <Shield />, href: `/${locale}/admin` }]
                  : []),
                ...(portal === "platform" && user.hasWorkspace
                  ? [{ label: t("goToWorkspace"), icon: <Building2 />, href: `/${locale}/app` }]
                  : []),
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
        <CommandPalette nav={nav} quickCreate={quickCreate} navigationOnly={!workspace} />
      ) : null}
    </div>
  );
}
