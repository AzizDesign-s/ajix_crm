import { PageHeader } from "@/components/ui/page-header";
import { getTranslations } from "next-intl/server";
import { buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { InvoiceBuilder } from "@/features/platform/invoice-builder";
import { getInvoiceTermsDefaults } from "@/features/platform/settings-config-read";
import { operationsCopy } from "@/features/platform/operations-copy";
import { commercialCopy } from "@/features/platform/commercial-copy";
import { Link } from "@/i18n/navigation";
import { requirePlatform } from "@/lib/auth/platform";
import { first, type SearchParams } from "@/lib/list-params";
import { canPlatform } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata() {
  const t = await getTranslations("admin");
  return { title: t("invoiceNew") };
}

export default async function NewInvoicePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const access = await requirePlatform("billing.manage");
  const { locale } = await params;
  const c = operationsCopy(locale),
    ui = commercialCopy(locale);
  const t = await getTranslations("admin"),
    tn = await getTranslations("nav");
  const db = await createClient();
  const [{ data: orgs, error }, { data: subscriptions }] = await Promise.all([
    db.from("organizations").select("id,name,currency").order("name").limit(1000),
    db
      .from("subscriptions")
      .select(
        "organization_id,price,currency,billing_cycle,package_versions(packages!package_versions_package_id_fkey(name))",
      )
      .in("status", ["trialing", "active", "grace", "suspended"])
      .order("created_at")
      .limit(1000),
  ]);
  const packages = new Map(
    (subscriptions ?? []).flatMap((s) => {
      const name = (s.package_versions as unknown as { packages: { name: string } | null } | null)?.packages?.name;
      return name && Number(s.price) > 0
        ? [
            [
              s.organization_id as string,
              { name, price: String(s.price), annual: s.billing_cycle === "annual", currency: s.currency as string },
            ] as const,
          ]
        : [];
    }),
  );
  return (
    <>
      {error || !orgs?.length ? (
        <PageHeader
          title={t("invoiceNew")}
          description={c.draftHelp}
          breadcrumbs={[{ label: tn("billing"), href: "/admin/billing" }, { label: t("invoiceNew") }]}
        />
      ) : null}
      {error ? (
        <Card>
          <ErrorState
            title={ui.loadFailed}
            body={ui.loadHelp}
            action={
              <a href={"/" + locale + "/admin/billing/new"} className={buttonClass("outline")}>
                {ui.retry}
              </a>
            }
          />
        </Card>
      ) : !orgs?.length ? (
        <Card>
          <EmptyState
            title={c.noOrganizations}
            body={c.noOrganizationsBody}
            action={
              canPlatform(access, "organizations.manage") ? (
                <Link href="/admin/organizations/new" className={buttonClass()}>
                  {t("newOrganization")}
                </Link>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <InvoiceBuilder
          defaultDueDays={(await getInvoiceTermsDefaults()).invoice_due_days}
          organizations={orgs.map((o) => {
            const own = packages.get(o.id);
            // A price in another currency is not carried over.
            return {
              value: o.id,
              label: o.name,
              currency: o.currency,
              package: own?.currency === o.currency ? own : undefined,
            };
          })}
          defaultOrg={first((await searchParams).org)}
        />
      )}
    </>
  );
}
