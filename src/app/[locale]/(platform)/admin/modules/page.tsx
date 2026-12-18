import { getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { ModuleAvailabilityToggle } from "@/features/platform/components";
import { requirePlatform } from "@/lib/auth/platform";
import { canPlatform } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("modules") };
}

export default async function ModulesPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const access = await requirePlatform("modules.read");
  const tn = await getTranslations("nav");
  const supabase = await createClient();
  const [{ data: modules }, { data: deps }, { data: activations }] = await Promise.all([
    supabase.from("modules").select("key, name, name_ar, description, category, is_available").order("sort_order"),
    supabase.from("module_dependencies").select("module_key, depends_on"),
    supabase.from("organization_module_activations").select("module_key").eq("is_active", true),
  ]);
  const usage = new Map<string, number>();
  for (const a of activations ?? []) usage.set(a.module_key, (usage.get(a.module_key) ?? 0) + 1);
  return (
    <>
      <PageHeader title={tn("modules")} />
      <Card>
        <ul className="divide-y divide-border">
          {(modules ?? []).map((m) => (
            <li key={m.key} className="flex items-center gap-4 px-5 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">
                  {locale === "ar" && m.name_ar ? m.name_ar : m.name} <Badge>{m.category}</Badge>{" "}
                  <span className="font-mono text-xs text-muted">{m.key}</span>
                </p>
                <p className="text-xs text-muted">
                  {m.description}
                  {(deps ?? []).some((d) => d.module_key === m.key)
                    ? ` · ← ${(deps ?? [])
                        .filter((d) => d.module_key === m.key)
                        .map((d) => d.depends_on)
                        .join(", ")}`
                    : ""}{" "}
                  · {usage.get(m.key) ?? 0} orgs
                </p>
              </div>
              {m.category !== "system" ? (
                <ModuleAvailabilityToggle
                  moduleKey={m.key}
                  available={m.is_available}
                  disabled={!canPlatform(access, "modules.manage")}
                />
              ) : null}
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
