import { AdminListPagination, AdminListToolbar, AdminRowAction } from "@/components/platform/admin-list-controls";
import { getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Alert, EmptyState, ErrorState } from "@/components/ui/feedback";

import { PageHeader, DescriptionList } from "@/components/ui/page-header";
import { OptimusTable } from "@/components/platform/optimus-table";

import { commercialTableLabels, OptimusListMetrics } from "@/features/platform/optimus-commercial-ui";

import { commercialCopy } from "@/features/platform/commercial-copy";
import { ModuleRegistryActions } from "@/features/platform/module-registry-actions";
import { operationsCopy } from "@/features/platform/operations-copy";
import { Link } from "@/i18n/navigation";
import { requirePlatform } from "@/lib/auth/platform";
import { buildQueryString, first, parseListParams, type SearchParams } from "@/lib/list-params";
import { canPlatform } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatNumber } from "@/lib/utils";

const path = "/admin/modules";
const categories = ["system", "base", "optional"] as const;
export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("modules") };
}
export default async function ModulesPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { locale } = await params;
  const access = await requirePlatform("modules.read");
  const t = await getTranslations("nav");
  const tc = await getTranslations("common");
  const c = operationsCopy(locale),
    ui = commercialCopy(locale);
  const search = await searchParams;
  const q = (first(search.q) ?? "").trim().toLowerCase().slice(0, 100);
  const category = categories.find((v) => v === first(search.category));
  const status = ["available", "unavailable", "required"].find((v) => v === first(search.status));
  const order = first(search.order);
  const lp = parseListParams(search, { sortable: [], defaultSort: "registry" });
  const filtered = Boolean(q || category || status || order);
  const db = await createClient();
  const [catalog, dependencies, activation] = await Promise.all([
    db.from("modules").select("key,name,name_ar,description,category,is_available").order("sort_order"),
    db.from("module_dependencies").select("module_key,depends_on"),
    db.from("organization_module_activations").select("module_key", { count: "exact" }).eq("is_active", true),
  ]);
  const modules = catalog.data ?? [];
  const deps = dependencies.data ?? [];
  const hasCounts = !activation.error && activation.count === (activation.data?.length ?? 0);
  const counts = new Map<string, number>();
  for (const a of activation.data ?? []) counts.set(a.module_key, (counts.get(a.module_key) ?? 0) + 1);
  const byKey = new Map(modules.map((m) => [m.key, m]));
  const mName = (key: string) => {
    const m = byKey.get(key);
    return (locale === "ar" ? m?.name_ar : m?.name) || m?.name || key;
  };
  const matches = modules.filter((m) => {
    const state = m.category === "system" ? "required" : m.is_available ? "available" : "unavailable";
    return (
      (!category || m.category === category) &&
      (!status || status === state) &&
      (!q || [m.name, m.name_ar, m.key, m.description].some((s) => s?.toLowerCase().includes(q)))
    );
  });
  if (order === "name")
    matches.sort((a, b) => mName(a.key).localeCompare(mName(b.key), locale) || a.key.localeCompare(b.key));
  const page = Math.min(lp.page, Math.max(1, Math.ceil(matches.length / lp.pageSize)));
  const rows = matches.slice((page - 1) * lp.pageSize, page * lp.pageSize);
  const selected = modules.find((module) => module.key === first(search.module));
  const hrefFor = (key: string | null) => path + buildQueryString(search, { module: key });
  const manage = canPlatform(access, "modules.manage");
  const focusInfo = (m: (typeof modules)[number]) => {
    const system = m.category === "system",
      state: "required" | "available" | "unavailable" = system
        ? "required"
        : m.is_available
          ? "available"
          : "unavailable";
    const prerequisites = deps
      .filter((dependency) => dependency.module_key === m.key)
      .map((dependency) => dependency.depends_on);
    const dependents = deps
      .filter((dependency) => dependency.depends_on === m.key)
      .map((dependency) => mName(dependency.module_key));
    const blocked = prerequisites.some(
      (key) => byKey.get(key)?.is_available === false && byKey.get(key)?.category !== "system",
    );
    const workspaceCount = hasCounts && !system ? (counts.get(m.key) ?? 0) : null;
    const label = mName(m.key);
    return { system, state, prerequisites, dependents, blocked, workspaceCount, label };
  };
  const selectedInfo = selected ? focusInfo(selected) : null;
  const toolbar = (
    <AdminListToolbar
      searchPlaceholder={c.searchModules}
      resultCount={catalog.error ? undefined : matches.length}
      filters={[
        { key: "category", label: c.category, options: categories.map((value) => ({ value, label: c[value] })) },
        {
          key: "status",
          label: tc("status"),
          options: (["available", "unavailable", "required"] as const).map((value) => ({ value, label: c[value] })),
        },
        { key: "order", label: ui.sort, options: [{ value: "name", label: tc("name") }] },
      ]}
    />
  );
  return (
    <>
      <PageHeader title={t("modules")} description={c.modulesIntro} />
      {!catalog.error ? (
        <OptimusListMetrics
          locale={locale}
          items={[
            { label: t("modules"), value: modules.length },
            {
              label: c.required,
              href: "/admin/modules?status=required",
              color: 4,
              value: modules.filter((m) => m.category === "system").length,
            },
            {
              label: c.available,
              color: 3,
              value: modules.filter((m) => m.category !== "system" && m.is_available).length,
            },
          ]}
        />
      ) : null}
      {selected && selectedInfo ? (
        <Card id="module-details">
          <CardHeader
            title={selectedInfo.label}
            description={selected.description || c.noDescription}
            actions={
              <Link href={hrefFor(null)} className={buttonClass("outline", "sm")}>
                {tc("close")}
              </Link>
            }
          />
          <CardBody className="space-y-3">
            <DescriptionList
              items={[
                { label: c.category, value: c[selected.category as keyof typeof c] ?? selected.category },
                {
                  label: tc("status"),
                  value: (
                    <Badge tone={selected.is_available || selectedInfo.system ? "green" : "slate"}>
                      {c[selectedInfo.state]}
                    </Badge>
                  ),
                },
                { label: c.requires, value: selectedInfo.prerequisites.map(mName).join(", ") || "—" },
                { label: c.usedBy, value: selectedInfo.dependents.join(", ") || "—" },
                ...(!selectedInfo.system
                  ? [
                      {
                        label: c.using,
                        value:
                          selectedInfo.workspaceCount === null
                            ? c.usageUnknown
                            : formatNumber(selectedInfo.workspaceCount, locale),
                      },
                    ]
                  : []),
              ]}
            />
            {selectedInfo.blocked && !selected.is_available ? (
              <Alert tone="warning">{c.dependencyDisabled}</Alert>
            ) : null}
            {manage ? (
              <ModuleRegistryActions
                moduleKey={selected.key}
                name={selectedInfo.label}
                available={selected.is_available}
                system={selectedInfo.system || Boolean(dependencies.error)}
                blocked={selectedInfo.blocked}
                description={selected.description ?? ""}
                workspaceCount={selectedInfo.workspaceCount}
                dependents={selectedInfo.dependents}
              />
            ) : null}
          </CardBody>
        </Card>
      ) : null}
      <Card className={rows.length ? "border-0 bg-transparent shadow-none" : undefined}>
        {catalog.error ? (
          <ErrorState
            title={ui.loadFailed}
            body={ui.loadHelp}
            action={
              <a href={"/" + locale + path} className={buttonClass("outline")}>
                {ui.retry}
              </a>
            }
          />
        ) : (
          <>
            {!matches.length ? <div className="p-4">{toolbar}</div> : null}
            {dependencies.error || !hasCounts ? (
              <Alert tone="warning" className="m-4">
                {dependencies.error ? ui.loadHelp : c.usageUnknown}
              </Alert>
            ) : null}
            {!matches.length ? (
              <EmptyState
                title={filtered ? ui.noMatches : c.emptyModules}
                action={
                  filtered ? (
                    <Link href={path} className={buttonClass("outline")}>
                      {ui.clear}
                    </Link>
                  ) : undefined
                }
              />
            ) : (
              <OptimusTable
                id="commercial-modules"
                allowExport={manage}
                sync={{ table: "modules", account: access.userId }}
                toolbar={toolbar}
                columns={[
                  {
                    key: "module",
                    label: tc("name"),
                    required: true,
                    sort: {
                      direction: order === "name" ? "asc" : undefined,
                      href: path + buildQueryString(search, { order: order === "name" ? null : "name", page: null }),
                    },
                  },
                  { key: "category", label: c.category },
                  { key: "status", label: tc("status") },
                  { key: "usage", label: c.using },
                  { key: "dependencies", label: c.requires },
                  { key: "actions", label: ui.actions, required: true },
                ]}
                labels={commercialTableLabels(locale, c.emptyModules)}
                rows={rows.map((m) => {
                  const info = focusInfo(m);
                  return {
                    key: m.key,
                    cells: {
                      module: (
                        <>
                          <Link href={hrefFor(m.key) + "#module-details"} className="font-semibold hover:underline">
                            {info.label}
                          </Link>
                          <p className="mt-0.5 text-xs text-muted">{m.key}</p>
                        </>
                      ),
                      category: <Badge>{c[m.category as keyof typeof c] ?? m.category}</Badge>,
                      status: <Badge tone={m.is_available || info.system ? "green" : "slate"}>{c[info.state]}</Badge>,
                      usage: info.system
                        ? "—"
                        : info.workspaceCount === null
                          ? c.usageUnknown
                          : formatNumber(info.workspaceCount, locale),
                      dependencies: info.prerequisites.map(mName).join(", ") || "—",
                      actions: (
                        <AdminRowAction href={hrefFor(m.key) + "#module-details"} label={tc("details")} kind="view" />
                      ),
                    },
                  };
                })}
                footer={<AdminListPagination page={page} pageSize={lp.pageSize} total={matches.length} />}
              />
            )}
          </>
        )}
      </Card>
    </>
  );
}
