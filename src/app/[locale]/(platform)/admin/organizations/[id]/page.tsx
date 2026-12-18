import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Alert } from "@/components/ui/feedback";
import { DescriptionList, LinkTabs, PageHeader } from "@/components/ui/page-header";
import {
  EntitlementSelect,
  OrgStatusControls,
  ResendOwnerInvite,
  SubscriptionActions,
} from "@/features/platform/components";
import { Link } from "@/i18n/navigation";
import { requirePlatform } from "@/lib/auth/platform";
import { first, type SearchParams } from "@/lib/list-params";
import { canPlatform } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatBytes, formatCurrency, formatDate, formatDateTime } from "@/lib/utils";

export default async function OrganizationDetail({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { locale, id } = await params;
  const access = await requirePlatform("organizations.read");
  const t = await getTranslations("admin");
  const tn = await getTranslations("nav");
  const tc = await getTranslations("common");
  const tab = first((await searchParams).tab) ?? "overview";
  const supabase = await createClient();
  const { data: org } = await supabase.from("organizations").select("*").eq("id", id).maybeSingle();
  if (!org) notFound();

  const [{ data: subs }, { data: members }, { data: history }] = await Promise.all([
    supabase
      .from("subscriptions")
      .select(
        "id, status, billing_cycle, price, currency, user_limit, storage_limit_mb, trial_ends_at, current_period_start, current_period_end, grace_ends_at, scheduled_change, cancel_reason, package_versions(id, version, packages!package_versions_package_id_fkey(name))",
      )
      .eq("organization_id", id)
      .order("created_at", { ascending: false }),
    supabase.from("organization_memberships").select("id, status", { count: "exact" }).eq("organization_id", id),
    supabase
      .from("subscription_history")
      .select("event, from_status, to_status, details, created_at")
      .eq("organization_id", id)
      .order("created_at", { ascending: false })
      .limit(30),
  ]);
  type Sub = NonNullable<typeof subs>[number] & {
    package_versions: { id: string; version: number; packages: { name: string } | null } | null;
  };
  const sub =
    ((subs ?? []) as unknown as Sub[]).find((s) => ["trialing", "active", "grace", "suspended"].includes(s.status)) ??
    ((subs ?? []) as unknown as Sub[])[0];
  const activeMembers = (members ?? []).filter((m) => m.status === "active").length;
  const canManage = canPlatform(access, "organizations.manage");
  let body: React.ReactNode = null;

  if (tab === "overview") {
    body = (
      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader
            title={tc("details")}
            actions={
              canManage ? (
                <OrgStatusControls
                  orgId={org.id}
                  status={org.status}
                  slug={org.slug}
                  canDelete={canPlatform(access, "organizations.delete")}
                />
              ) : undefined
            }
          />
          <CardBody>
            {org.suspension_reason ? (
              <Alert tone="warning" className="mb-4">
                {org.suspension_reason}
              </Alert>
            ) : null}
            {org.data_retention_until ? (
              <Alert tone="danger" className="mb-4">
                {t("purgeHint")} {formatDate(org.data_retention_until, locale)}
              </Alert>
            ) : null}
            <DescriptionList
              items={[
                {
                  label: tc("status"),
                  value: <StatusBadge status={org.status} label={t(`orgStatus.${org.status}` as "orgStatus.active")} />,
                },
                { label: t("orgWizard.slug"), value: <span className="font-mono">{org.slug}</span> },
                { label: tc("email"), value: org.contact_email ?? "—" },
                { label: tc("phone"), value: org.contact_phone ?? "—" },
                { label: tc("city"), value: [org.city, org.country].filter(Boolean).join(", ") || "—" },
                { label: tc("currency"), value: org.currency },
                { label: t("activeUsers"), value: `${activeMembers}${sub?.user_limit ? ` / ${sub.user_limit}` : ""}` },
                {
                  label: t("storage"),
                  value: `${formatBytes(org.storage_used_bytes)}${sub?.storage_limit_mb ? ` / ${formatBytes(sub.storage_limit_mb * 1048576)}` : ""}`,
                },
                { label: tc("createdAt"), value: formatDateTime(org.created_at, locale) },
              ]}
            />
          </CardBody>
        </Card>
        <Card>
          <CardHeader title={t("orgWizard.step3")} description={t("orgWizard.provisioned")} />
          <CardBody>
            {canManage ? <ResendOwnerInvite orgId={org.id} defaultEmail={org.contact_email ?? ""} /> : null}
          </CardBody>
        </Card>
      </div>
    );
  } else if (tab === "subscription") {
    const { data: versions } = await supabase
      .from("package_versions")
      .select("id, version, packages!package_versions_package_id_fkey(name)")
      .eq("is_published", true)
      .order("created_at", { ascending: false });
    const versionOptions = (
      (versions ?? []) as unknown as { id: string; version: number; packages: { name: string } | null }[]
    ).map((v) => ({ value: v.id, label: `${v.packages?.name} v${v.version}` }));
    body = (
      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader title={tn("subscriptions")} />
          <CardBody className="space-y-4">
            <DescriptionList
              items={[
                {
                  label: t("orgWizard.package"),
                  value: sub?.package_versions
                    ? `${sub.package_versions.packages?.name} v${sub.package_versions.version}`
                    : "—",
                },
                {
                  label: tc("status"),
                  value: sub ? (
                    <StatusBadge status={sub.status} label={t(`subStatus.${sub.status}` as "subStatus.active")} />
                  ) : (
                    "—"
                  ),
                },
                { label: t("orgWizard.billingCycle"), value: sub?.billing_cycle ?? "—" },
                { label: tc("amount"), value: sub ? formatCurrency(sub.price, sub.currency, locale) : "—" },
                { label: t("startsAt"), value: formatDate(sub?.current_period_start, locale) },
                { label: t("endsAt"), value: formatDate(sub?.current_period_end, locale) },
                { label: t("subStatus.trialing"), value: formatDate(sub?.trial_ends_at, locale) },
                { label: t("subStatus.grace"), value: formatDate(sub?.grace_ends_at, locale) },
              ]}
            />
            {sub?.scheduled_change ? (
              <Alert tone="info" title={t("scheduledChange")}>
                <code className="text-xs">{JSON.stringify(sub.scheduled_change)}</code>
              </Alert>
            ) : null}
            {canPlatform(access, "subscriptions.manage") ? (
              <SubscriptionActions
                orgId={org.id}
                status={sub?.status ?? null}
                versions={versionOptions}
                scheduled={Boolean(sub?.scheduled_change)}
              />
            ) : null}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title={t("history")} />
          <ul className="divide-y divide-border">
            {(history ?? []).map((h, i) => (
              <li key={i} className="flex justify-between gap-3 px-5 py-2 text-sm">
                <span>
                  {h.event.replace(/_/g, " ")}{" "}
                  {h.from_status ? (
                    <span className="text-xs text-muted">
                      {h.from_status} → {h.to_status}
                    </span>
                  ) : null}
                </span>
                <span className="text-xs text-muted">{formatDateTime(h.created_at, locale)}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    );
  } else if (tab === "modules") {
    const [{ data: modules }, { data: ents }, { data: acts }, { data: ctxData }] = await Promise.all([
      supabase.from("modules").select("key, name, category").order("sort_order"),
      supabase.from("organization_module_entitlements").select("module_key, grant_type").eq("organization_id", id),
      supabase.from("organization_module_activations").select("module_key, is_active").eq("organization_id", id),
      sub?.package_versions
        ? supabase
            .from("package_version_modules")
            .select("module_key, inclusion")
            .eq("package_version_id", sub.package_versions.id)
        : Promise.resolve({ data: [] as { module_key: string; inclusion: string }[] }),
    ]);
    const ent = new Map((ents ?? []).map((e) => [e.module_key, e.grant_type as "grant" | "revoke"]));
    const act = new Map((acts ?? []).map((a) => [a.module_key, a.is_active]));
    const plan = new Map((ctxData ?? []).map((m) => [m.module_key, m.inclusion]));
    body = (
      <Card>
        <ul className="divide-y divide-border">
          {(modules ?? []).map((m) => (
            <li key={m.key} className="flex flex-wrap items-center gap-3 px-5 py-2.5">
              <div className="min-w-0 flex-1 text-sm">
                <span className="font-medium">{m.name}</span> <Badge>{m.category}</Badge>{" "}
                <Badge
                  tone={
                    plan.get(m.key) === "included" || m.category === "system"
                      ? "green"
                      : plan.get(m.key) === "optional"
                        ? "violet"
                        : "slate"
                  }
                >
                  {m.category === "system" || plan.get(m.key) === "included"
                    ? t("included")
                    : plan.get(m.key) === "optional"
                      ? t("optionalModule")
                      : t("notIncluded")}
                </Badge>
                {act.get(m.key) ? (
                  <Badge tone="blue" className="ms-1">
                    {tc("active")}
                  </Badge>
                ) : null}
              </div>
              {m.category !== "system" ? (
                <EntitlementSelect
                  orgId={org.id}
                  moduleKey={m.key}
                  value={ent.get(m.key) ?? null}
                  disabled={!canPlatform(access, "modules.manage")}
                />
              ) : null}
            </li>
          ))}
        </ul>
      </Card>
    );
  } else if (tab === "billing") {
    const { data: invoices } = await supabase
      .from("billing_invoices")
      .select("id, invoice_number, status, total, balance_due, currency, due_date")
      .eq("organization_id", id)
      .order("issue_date", { ascending: false });
    body = (
      <Card>
        <ul className="divide-y divide-border">
          {(invoices ?? []).length === 0 ? (
            <li className="px-5 py-10 text-center text-sm text-muted">{tc("noData")}</li>
          ) : null}
          {(invoices ?? []).map((i) => (
            <li key={i.id} className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm">
              <Link href={`/admin/billing/${i.id}`} className="font-mono text-xs hover:underline">
                {i.invoice_number}
              </Link>
              <StatusBadge status={i.status} label={t(`invoiceStatus.${i.status}` as "invoiceStatus.paid")} />
              <span className="tabular">{formatCurrency(i.total, i.currency, locale)}</span>
              <span className="text-xs text-muted">
                {t("balanceDue")} {formatCurrency(i.balance_due, i.currency, locale)}
              </span>
            </li>
          ))}
        </ul>
        {canPlatform(access, "billing.manage") ? (
          <CardBody>
            <Link href={`/admin/billing/new?org=${org.id}`} className="text-sm text-primary hover:underline">
              {t("invoiceNew")}
            </Link>
          </CardBody>
        ) : null}
      </Card>
    );
  } else {
    const { data: logs } = await supabase
      .from("audit_logs")
      .select("id, action, summary, actor_type, created_at")
      .eq("organization_id", id)
      .order("created_at", { ascending: false })
      .limit(100);
    body = (
      <Card>
        <ul className="divide-y divide-border text-sm">
          {(logs ?? []).map((l) => (
            <li key={l.id} className="flex justify-between gap-3 px-5 py-2">
              <span>
                <span className="font-mono text-xs">{l.action}</span>{" "}
                {l.summary ? <span className="text-muted">· {l.summary}</span> : null}
              </span>
              <span className="text-xs text-muted">
                {l.actor_type} · {formatDateTime(l.created_at, locale)}
              </span>
            </li>
          ))}
        </ul>
      </Card>
    );
  }

  const base = `/admin/organizations/${org.id}`;
  return (
    <>
      <PageHeader
        title={org.name}
        description={org.industry ?? undefined}
        breadcrumbs={[{ label: tn("organizations"), href: "/admin/organizations" }, { label: org.name }]}
      />
      <LinkTabs
        active={tab}
        tabs={[
          { key: "overview", label: tc("overview"), href: base },
          { key: "subscription", label: tn("subscriptions"), href: `${base}?tab=subscription` },
          { key: "modules", label: t("entitlements"), href: `${base}?tab=modules` },
          { key: "billing", label: tn("billing"), href: `${base}?tab=billing` },
          { key: "audit", label: tn("audit"), href: `${base}?tab=audit` },
        ]}
      />
      {body}
    </>
  );
}
