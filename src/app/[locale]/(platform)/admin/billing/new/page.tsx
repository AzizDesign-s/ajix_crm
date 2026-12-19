import { getTranslations } from "next-intl/server";
import { buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { OptimusCommercialHeader as PageHeader } from "@/features/platform/optimus-commercial-ui";
import { InvoiceBuilder } from "@/features/platform/invoice-builder";
import { getInvoiceTermsDefaults } from "@/features/platform/settings-config-read";
import { operationsCopy } from "@/features/platform/operations-copy";
import { commercialCopy } from "@/features/platform/commercial-copy";
import { Link } from "@/i18n/navigation";
import { requirePlatform } from "@/lib/auth/platform";
import { first, type SearchParams } from "@/lib/list-params";
import { canPlatform } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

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
  const { data: orgs, error } = await db.from("organizations").select("id,name,currency").order("name").limit(1000);
  return (
    <>
      {error || !orgs?.length ? (
        <PageHeader
          area="billing"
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
          organizations={orgs.map((o) => ({ value: o.id, label: o.name, currency: o.currency }))}
          defaultOrg={first((await searchParams).org)}
        />
      )}
    </>
  );
}
