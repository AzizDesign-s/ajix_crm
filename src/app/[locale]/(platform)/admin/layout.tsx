import "@/styles/optimus-platform.css";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { AppShell } from "@/components/layouts/app-shell";
import { platformNav } from "@/config/navigation";
import { readOwnProfilePhoto } from "@/features/platform/profile-photo-storage";
import { getPlatformInbox } from "@/features/platform/notification-preferences-read";
import { platformBrandScope } from "@/features/platform/settings-branding-model";
import { readPlatformBranding } from "@/features/platform/settings-branding-read";
import { requirePlatform } from "@/lib/auth/platform";
import { getAccessSummary } from "@/lib/auth/session";
import { workspaceChoices } from "@/lib/auth/workspace-selector";
import { canPlatform } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import "@/styles/platform-branding.css";

export default async function PlatformLayout({ children }: { children: ReactNode }) {
  const access = await requirePlatform();
  const summary = (await getAccessSummary())!;
  const t = await getTranslations("nav");
  const supabase = await createClient();
  const [{ rows: notifications }, { brand }, identity, avatarUrl] = await Promise.all([
    getPlatformInbox(15),
    readPlatformBranding(),
    supabase.rpc("platform_settings_read", { p_key: "identity" }),
    readOwnProfilePhoto(),
  ]);
  const name = identity.data && typeof identity.data === "object" ? (identity.data as { name?: unknown }).name : null;
  const productName =
    typeof name === "string"
      ? name
          .replace(/[\u0000-\u001f\u007f]/g, "")
          .trim()
          .slice(0, 80) || "AJIX CRM"
      : "AJIX CRM";
  const nav = platformNav
    .map((g) => ({ ...g, items: g.items.filter((i) => !i.permission || canPlatform(access, i.permission)) }))
    .filter((g) => g.items.length > 0);
  return (
    <div data-platform-buttons {...platformBrandScope(brand)}>
      <AppShell
        portal="platform"
        superAdminDashboardChrome={access.roleKey === "super_admin"}
        platformBranding={{ name: productName, logo: brand.logo }}
        nav={nav}
        user={{
          name: summary.full_name ?? summary.email,
          email: summary.email,
          avatarUrl,
          hasWorkspace: workspaceChoices(summary.organizations).length > 0,
        }}
        notifications={notifications}
        quickCreate={
          [
            canPlatform(access, "organizations.manage") && {
              key: "org",
              label: t("organizations"),
              href: "/admin/organizations/new",
            },
            canPlatform(access, "billing.manage") && {
              key: "invoice",
              label: t("billing"),
              href: "/admin/billing/new",
            },
          ].filter(Boolean) as { key: string; label: string; href: string }[]
        }
      >
        {children}
      </AppShell>
    </div>
  );
}
