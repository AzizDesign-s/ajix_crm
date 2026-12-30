import { getTranslations } from "next-intl/server";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { DescriptionList } from "@/components/ui/page-header";
import { createClient } from "@/lib/supabase/server";
import { BillingContactForm } from "./billing-contact-form";
import { billingContact } from "./billing-contact-model";

/** Who the workspace wants billing questions sent to. Editable by the workspace, read-only for platform staff. */
export async function BillingContactCard({ org, editable }: { org: string; editable: boolean }) {
  const t = await getTranslations("billingContact");
  const tc = await getTranslations("common");
  const result = await (await createClient()).rpc("workspace_billing_contact", { p_org: org });
  const parsed = billingContact.nullable().safeParse(result.error ? undefined : (result.data ?? null));
  const contact = parsed.success ? parsed.data : null;
  return (
    <Card>
      <CardHeader title={t("title")} description={t("description")} />
      <CardBody className="@container">
        {!parsed.success ? (
          <p role="status" className="text-sm text-muted">
            {t("unavailable")}
          </p>
        ) : editable ? (
          <BillingContactForm key={contact?.updated_at ?? "none"} org={org} contact={contact} />
        ) : contact ? (
          <DescriptionList
            items={(["name", "email", "phone", "address", "city"] as const).map((key) => ({
              label: tc(key),
              value: contact[key] ? <bdi className="break-words">{contact[key]}</bdi> : "—",
            }))}
          />
        ) : (
          <p className="text-sm text-muted">{t("none")}</p>
        )}
      </CardBody>
    </Card>
  );
}
