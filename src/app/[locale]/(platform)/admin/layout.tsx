import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { AppShell } from "@/components/layouts/app-shell";
import { platformNav } from "@/config/navigation";
import { requirePlatform } from "@/lib/auth/platform";
import { getAccessSummary } from "@/lib/auth/session";
import { canPlatform } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

export default async function PlatformLayout({ children }: { children: ReactNode }) {
  const access = await requirePlatform();
  const summary = (await getAccessSummary())!;
  const t = await getTranslations("nav");
  const supabase = await createClient();
  const { data: notifications } = await supabase
    .from("notifications")
    .select("id, title, body, link, created_at, read_at")
    .eq("user_id", access.userId)
    .is("organization_id", null)
    .order("created_at", { ascending: false })
    .limit(15);
  const nav = platformNav
    .map((g) => ({ ...g, items: g.items.filter((i) => !i.permission || canPlatform(access, i.permission)) }))
    .filter((g) => g.items.length > 0);
  return (
    <AppShell
      portal="platform"
      nav={nav}
      user={{
        name: summary.full_name ?? summary.email,
        email: summary.email,
        isPlatform: true,
        hasWorkspace: summary.organizations.some((o) => o.membership_status === "active"),
      }}
      notifications={notifications ?? []}
      quickCreate={
        [
          canPlatform(access, "organizations.manage") && {
            key: "org",
            label: t("organizations"),
            href: "/admin/organizations/new",
          },
          canPlatform(access, "billing.manage") && { key: "invoice", label: t("billing"), href: "/admin/billing/new" },
        ].filter(Boolean) as { key: string; label: string; href: string }[]
      }
    >
      {children}
    </AppShell>
  );
}
